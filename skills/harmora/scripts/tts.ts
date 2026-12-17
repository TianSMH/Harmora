import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { EdgeTTS } from "@andresaya/edge-tts";
import type {
  SceneTiming,
  ScriptSpec,
  TimingData,
  WordToken,
} from "../src/core/types";
import {
  getStringFlag,
  parseArgs,
  probeDurationMs,
  resolveProjectDir,
} from "./shared";
import {
  ensureVoiceEnvInstalled,
  loadVoiceProfile,
  rateStringToSpeed,
  resolveWorkerScript,
  type VoiceProfile,
} from "./voice";
import {
  DELIVERY_PRESETS,
  applyVoiceEnvironment,
  normalizeDelivery,
  normalizeEnvironment,
  type VoiceEnvironment,
} from "./voice-fx";

const FPS = 30;
const WIDTH = 1920;
const HEIGHT = 1080;

const EDGE_VOICE_MAP: Record<string, string> = {
  en: "en-US-BrianMultilingualNeural",
  id: "id-ID-GadisNeural",
  es: "es-ES-AlvaroNeural",
  fr: "fr-FR-HenriNeural",
  de: "de-DE-ConradNeural",
  ja: "ja-JP-KeitaNeural",
  ko: "ko-KR-InJoonNeural",
  zh: "zh-CN-YunxiNeural",
  pt: "pt-BR-AntonioNeural",
  hi: "hi-IN-MadhurNeural",
  ar: "ar-SA-HamedNeural",
  it: "it-IT-DiegoNeural",
  nl: "nl-NL-MaartenNeural",
};

const DEFAULT_EDGE_RATE = "+12%";
const DEFAULT_EDGE_PITCH = "+2Hz";

const OPENAI_DEFAULT_VOICE = "onyx";
const ELEVENLABS_DEFAULT_VOICE = "JBFqnCBsd6RMkjVDRZzb";
const GEMINI_DEFAULT_VOICE = "Charon";

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normAlphaNum(str: string): string {
  return str.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function sanitizeNarrationDashes(narration: string): string {
  return narration
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/,\s*,+/g, ",")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function tokenizeScriptWords(narration: string): string[] {
  const clean = sanitizeNarrationDashes(narration);
  return clean.split(/\s+/).filter(Boolean);
}

export function restorePunctuation(
  rawWords: WordToken[],
  originalNarration: string
): WordToken[] {
  if (rawWords.length === 0) return rawWords;
  const scriptTokens = tokenizeScriptWords(originalNarration);
  if (scriptTokens.length === 0) return rawWords;

  const restored: WordToken[] = [];
  let rIdx = 0;

  for (let sIdx = 0; sIdx < scriptTokens.length && rIdx < rawWords.length; sIdx++) {
    const sTok = scriptTokens[sIdx];
    const sNorm = normAlphaNum(sTok);
    if (!sNorm) continue;

    // 1. Check direct or ±2 lookahead single-token match
    let matchedSingle = -1;
    for (let look = 0; look <= 2 && rIdx + look < rawWords.length; look++) {
      const rNorm = normAlphaNum(rawWords[rIdx + look].text);
      if (rNorm === sNorm) {
        matchedSingle = rIdx + look;
        break;
      }
    }

    if (matchedSingle !== -1) {
      // Emit any skipped raw tokens before match cleanly
      while (rIdx < matchedSingle) {
        restored.push(rawWords[rIdx]);
        rIdx++;
      }
      restored.push({
        text: sTok,
        startMs: rawWords[rIdx].startMs,
        endMs: rawWords[rIdx].endMs,
      });
      rIdx++;
      continue;
    }

    // 2. Check 2-token or 3-token merge (e.g. "two" + "key" -> "two-key", "Wi" + "Fi" -> "Wi-Fi")
    let mergedSpan = 0;
    let combined = "";
    for (let k = 0; k < 3 && rIdx + k < rawWords.length; k++) {
      combined += normAlphaNum(rawWords[rIdx + k].text);
      if (combined === sNorm) {
        mergedSpan = k + 1;
        break;
      }
    }

    if (mergedSpan > 1) {
      restored.push({
        text: sTok,
        startMs: rawWords[rIdx].startMs,
        endMs: rawWords[rIdx + mergedSpan - 1].endMs,
      });
      rIdx += mergedSpan;
      continue;
    }

    // 3. Fallback: keep raw token timing, apply punctuation if prefix matches
    const rCurr = rawWords[rIdx];
    const rNorm = normAlphaNum(rCurr.text);
    if (rNorm && (sNorm.startsWith(rNorm) || rNorm.startsWith(sNorm))) {
      restored.push({
        text: sTok,
        startMs: rCurr.startMs,
        endMs: rCurr.endMs,
      });
    } else {
      restored.push(rCurr);
    }
    rIdx++;
  }

  while (rIdx < rawWords.length) {
    restored.push(rawWords[rIdx]);
    rIdx++;
  }

  return restored;
}

function alignWordsProportionally(text: string, totalMs: number): WordToken[] {
  const words = tokenizeScriptWords(text);
  if (words.length === 0) return [];

  const padStart = Math.min(40, Math.floor(totalMs * 0.03));
  const usableMs = Math.max(100, totalMs - padStart * 2);
  const weights = words.map((w) => Math.max(1, normAlphaNum(w).length) + 1.5);
  const weightSum = weights.reduce((a, b) => a + b, 0);

  let cursor = padStart;
  return words.map((word, idx) => {
    const share = (weights[idx] / weightSum) * usableMs;
    const startMs = Math.round(cursor);
    const endMs =
      idx === words.length - 1
        ? Math.max(startMs + 60, totalMs - padStart)
        : Math.max(startMs + 50, Math.round(cursor + share));
    cursor += share;
    return { text: word, startMs, endMs };
  });
}

async function toBuffer(audio: unknown): Promise<Buffer> {
  if (Buffer.isBuffer(audio)) return audio;
  if (audio instanceof Uint8Array) return Buffer.from(audio);
  if (audio && typeof (audio as Blob).arrayBuffer === "function") {
    return Buffer.from(await (audio as Blob).arrayBuffer());
  }
  throw new Error("Unsupported audio buffer type from TTS provider.");
}

function trimTrailingSilence(
  audioPath: string,
  rawDurationMs: number,
  minKeepMs: number
): number {
  const tmpPath = `${audioPath}.trim.mp3`;
  try {
    const res = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        audioPath,
        "-af",
        "areverse,silenceremove=start_periods=1:start_duration=0.05:start_threshold=-48dB,areverse",
        "-c:a",
        "libmp3lame",
        "-ar",
        "44100",
        "-b:a",
        "192k",
        tmpPath,
      ],
      { encoding: "utf8" }
    );
    if (res.status === 0 && fs.existsSync(tmpPath)) {
      const trimmedMs = probeDurationMs(tmpPath);
      if (
        trimmedMs >= Math.max(minKeepMs, Math.round(rawDurationMs * 0.65)) &&
        trimmedMs < rawDurationMs
      ) {
        fs.renameSync(tmpPath, audioPath);
        return trimmedMs;
      }
    }
  } catch {
    // Fall back to raw untrimmed clip cleanly
  }
  fs.rmSync(tmpPath, { force: true });
  return rawDurationMs;
}

async function synthesizeEdge(
  text: string,
  voice: string,
  rate: string,
  pitch: string,
  outPath: string
): Promise<{ durationMs: number; words: WordToken[] }> {
  let result: Awaited<ReturnType<EdgeTTS["generate"]>> | undefined;
  let lastErr: unknown;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const tts = new EdgeTTS();
      result = await tts.generate(text, voice, { rate, pitch });
      break;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryable =
        msg.includes("429") ||
        msg.includes("HANDSHAKE") ||
        msg.includes("ECONNRESET") ||
        msg.includes("ETIMEDOUT");
      if (!isRetryable || attempt === 4) {
        throw err;
      }
      const backoffMs = 1800 * Math.pow(2, attempt);
      console.warn(`[harmora:tts] Edge TTS rate-limited (${msg}); retrying in ${backoffMs}ms...`);
      await sleep(backoffMs);
    }
  }

  if (!result) {
    throw lastErr ?? new Error("Edge TTS failed after retries.");
  }

  const buf = await toBuffer(result.audio);
  fs.writeFileSync(outPath, buf);

  const rawDurationMs = probeDurationMs(outPath);
  const rawBounds = Array.isArray(result.wordBoundaries) ? result.wordBoundaries : [];

  if (rawBounds.length === 0) {
    const durationMs = trimTrailingSilence(outPath, rawDurationMs, 0);
    return { durationMs, words: alignWordsProportionally(text, durationMs) };
  }

  const rawMax = Math.max(
    ...rawBounds.map((wb) => (Number(wb.offset) || 0) + (Number(wb.duration) || 0))
  );
  const divisor = rawMax > rawDurationMs * 50 ? 10_000 : 1;

  const parsedWords: WordToken[] = rawBounds
    .map((wb) => {
      const startMs = Math.max(0, Math.round((Number(wb.offset) || 0) / divisor));
      const durMs = Math.max(40, Math.round((Number(wb.duration) || 0) / divisor));
      return {
        text: String(wb.text ?? "").trim(),
        startMs,
        endMs: Math.min(rawDurationMs, startMs + durMs),
      };
    })
    .filter((w) => w.text.length > 0 && w.endMs > w.startMs);

  const maxWordEndMs = parsedWords.length > 0 ? Math.max(...parsedWords.map((w) => w.endMs)) : 0;
  const durationMs = trimTrailingSilence(outPath, rawDurationMs, maxWordEndMs + 45);

  const clampedWords = parsedWords
    .map((w) => ({
      text: w.text,
      startMs: w.startMs,
      endMs: Math.min(durationMs, w.endMs),
    }))
    .filter((w) => w.endMs > w.startMs);

  const maxEnd = clampedWords.length > 0 ? Math.max(...clampedWords.map((w) => w.endMs)) : 0;
  if (clampedWords.length === 0 || maxEnd < durationMs * 0.15 || maxEnd > durationMs * 1.3) {
    return { durationMs, words: alignWordsProportionally(text, durationMs) };
  }

  return { durationMs, words: restorePunctuation(clampedWords, text) };
}

async function synthesizeElevenLabs(
  text: string,
  voice: string,
  outPath: string
): Promise<{ durationMs: number; words: WordToken[] }> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    throw new Error("ELEVENLABS_API_KEY is required when using provider 'elevenlabs'.");
  }

  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      output_format: "mp3_44100_128",
    }),
  });

  if (!resp.ok) {
    throw new Error(`ElevenLabs TTS failed (${resp.status}): ${await resp.text()}`);
  }

  const data = (await resp.json()) as {
    audio_base64: string;
    alignment?: {
      characters: string[];
      character_start_times_seconds: number[];
      character_end_times_seconds: number[];
    };
  };

  fs.writeFileSync(outPath, Buffer.from(data.audio_base64, "base64"));
  const durationMs = probeDurationMs(outPath);

  const align = data.alignment;
  if (!align || !align.characters?.length) {
    return { durationMs, words: alignWordsProportionally(text, durationMs) };
  }

  const words: WordToken[] = [];
  let buf = "";
  let wordStart = -1;
  let wordEnd = 0;

  for (let i = 0; i < align.characters.length; i++) {
    const ch = align.characters[i];
    const s = Math.round((align.character_start_times_seconds[i] ?? 0) * 1000);
    const e = Math.round((align.character_end_times_seconds[i] ?? 0) * 1000);

    if (/\s/.test(ch)) {
      if (buf.length > 0) {
        words.push({ text: buf, startMs: wordStart, endMs: Math.max(wordStart + 40, wordEnd) });
        buf = "";
        wordStart = -1;
      }
    } else {
      if (wordStart === -1) wordStart = s;
      wordEnd = e;
      buf += ch;
    }
  }
  if (buf.length > 0 && wordStart !== -1) {
    words.push({ text: buf, startMs: wordStart, endMs: Math.max(wordStart + 40, wordEnd) });
  }

  return {
    durationMs,
    words: words.length > 0 ? restorePunctuation(words, text) : alignWordsProportionally(text, durationMs),
  };
}

async function synthesizeOpenAI(
  text: string,
  voice: string,
  outPath: string
): Promise<{ durationMs: number; words: WordToken[] }> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is required when using provider 'openai'.");
  }

  const resp = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice,
      input: text,
      response_format: "mp3",
    }),
  });

  if (!resp.ok) {
    throw new Error(`OpenAI TTS failed (${resp.status}): ${await resp.text()}`);
  }

  fs.writeFileSync(outPath, Buffer.from(await resp.arrayBuffer()));
  const durationMs = probeDurationMs(outPath);

  try {
    const form = new FormData();
    form.append("file", new Blob([fs.readFileSync(outPath)], { type: "audio/mpeg" }), "scene.mp3");
    form.append("model", "whisper-1");
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");

    const tr = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });

    if (tr.ok) {
      const json = (await tr.json()) as {
        words?: Array<{ word: string; start: number; end: number }>;
      };
      if (Array.isArray(json.words) && json.words.length > 0) {
        const rawWords = json.words.map((w) => ({
          text: w.word.trim(),
          startMs: Math.round(w.start * 1000),
          endMs: Math.max(Math.round(w.start * 1000) + 40, Math.round(w.end * 1000)),
        }));
        return { durationMs, words: restorePunctuation(rawWords, text) };
      }
    }
  } catch {
    // Fallback cleanly
  }

  return { durationMs, words: alignWordsProportionally(text, durationMs) };
}

async function synthesizeGemini(
  text: string,
  voice: string,
  outPath: string
): Promise<{ durationMs: number; words: WordToken[] }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required when using provider 'gemini'.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
    }),
  });

  if (!resp.ok) {
    throw new Error(`Gemini TTS failed (${resp.status}): ${await resp.text()}`);
  }

  const data = (await resp.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ inlineData?: { data: string } }> };
    }>;
  };
  const inline = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) {
    throw new Error("Gemini TTS response missing inline audio data.");
  }

  const rawPcmPath = `${outPath}.pcm`;
  fs.writeFileSync(rawPcmPath, Buffer.from(inline.data, "base64"));

  const ff = spawnSync("ffmpeg", [
    "-y",
    "-f",
    "s16le",
    "-ar",
    "24000",
    "-ac",
    "1",
    "-i",
    rawPcmPath,
    "-c:a",
    "libmp3lame",
    "-b:a",
    "192k",
    outPath,
  ]);
  fs.rmSync(rawPcmPath, { force: true });

  if (ff.status !== 0) {
    throw new Error(`ffmpeg failed converting Gemini PCM audio: ${ff.stderr?.toString()}`);
  }

  const durationMs = probeDurationMs(outPath);
  return { durationMs, words: alignWordsProportionally(text, durationMs) };
}

function concatAndNormalizeScenes(
  sceneFiles: Array<{ path: string; pauseAfterMs: number }>,
  outMp3: string
): void {
  const args: string[] = ["-y"];
  const filterInputs: string[] = [];
  let inputIdx = 0;

  for (let i = 0; i < sceneFiles.length; i++) {
    const item = sceneFiles[i];
    args.push("-i", item.path);
    args.push("-f", "lavfi", "-t", (item.pauseAfterMs / 1000).toFixed(3), "-i", "anullsrc=r=48000:cl=stereo");

    filterInputs.push(`[${inputIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[s${i}]`);
    filterInputs.push(`[${inputIdx + 1}:a]aformat=sample_fmts=fltp:channel_layouts=stereo[p${i}]`);
    inputIdx += 2;
  }

  // Each scene is already individually mastered with its exact studio/acoustic environment via voice-fx.ts,
  // so concatenation preserves per-scene contrast (e.g. underwater -> podcast -> cavern) cleanly with safety peak limiting.
  const concatChain = sceneFiles.map((_, i) => `[s${i}][p${i}]`).join("");
  const filterComplex = `${filterInputs.join(";")};${concatChain}concat=n=${sceneFiles.length * 2}:v=0:a=1[raw];[raw]alimiter=limit=0.90:attack=3:release=60[out]`;

  args.push(
    "-filter_complex",
    filterComplex,
    "-map",
    "[out]",
    "-c:a",
    "libmp3lame",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-b:a",
    "192k",
    outMp3
  );

  const res = spawnSync("ffmpeg", args, { encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(`ffmpeg concat/master failed:\n${res.stderr}`);
  }
}

async function main() {
  const tStart = Date.now();
  const { flags } = parseArgs(process.argv.slice(2));
  const projectDir = resolveProjectDir(flags);
  const scriptPath = path.join(projectDir, "script.json");

  if (!fs.existsSync(scriptPath)) {
    throw new Error(`script.json not found at ${scriptPath}`);
  }

  const spec = JSON.parse(fs.readFileSync(scriptPath, "utf8").replace(/^\uFEFF/, "")) as ScriptSpec;
  if (!Array.isArray(spec.scenes) || spec.scenes.length === 0) {
    throw new Error("script.json must contain a non-empty scenes array.");
  }

  const rawProvider = (
    getStringFlag(flags, "provider") ||
    process.env.HARMORA_TTS_PROVIDER ||
    "edge"
  ).toLowerCase();
  const provider = rawProvider === "local" ? "f5tts" : rawProvider;

  const language = (spec.language || "en").toLowerCase().split("-")[0];
  let localProfile: VoiceProfile | undefined;
  let voice: string;
  if (provider === "f5tts") {
    const requestedVoice = getStringFlag(flags, "voice") || spec.voice;
    localProfile = loadVoiceProfile(requestedVoice);
    voice = localProfile.name;
  } else {
    const defaultVoice =
      provider === "elevenlabs"
        ? ELEVENLABS_DEFAULT_VOICE
        : provider === "openai"
          ? OPENAI_DEFAULT_VOICE
          : provider === "gemini"
            ? GEMINI_DEFAULT_VOICE
            : EDGE_VOICE_MAP[language] ?? EDGE_VOICE_MAP.en;
    voice = getStringFlag(flags, "voice") || spec.voice || defaultVoice;
  }

  const rate =
    getStringFlag(flags, "rate") ||
    spec.rate ||
    (provider === "f5tts" ? `${localProfile?.speed ?? 0.96}` : DEFAULT_EDGE_RATE);
  const pitch = getStringFlag(flags, "pitch") || spec.pitch || DEFAULT_EDGE_PITCH;
  const defaultDelivery = normalizeDelivery(getStringFlag(flags, "delivery") || spec.delivery);
  const defaultEnvFlag = getStringFlag(flags, "env") || getStringFlag(flags, "environment") || spec.environment;

  console.log(
    `[harmora:tts] Provider=${provider}, Language=${language}, Voice=${voice}, Rate=${rate}, Delivery=${defaultDelivery ?? "default"}, Env=${normalizeEnvironment(defaultEnvFlag)}`
  );

  const cacheDir = path.join(projectDir, ".tts-cache");
  fs.mkdirSync(cacheDir, { recursive: true });

  const sceneArtifacts: Array<{
    path: string;
    pauseAfterMs: number;
    durationMs: number;
    words: WordToken[];
  }> = new Array(spec.scenes.length);

  if (provider === "f5tts" && localProfile) {
    const explicitRateFlag = getStringFlag(flags, "rate");
    const profileCache = new Map<string, VoiceProfile>([[localProfile.name, localProfile]]);
    const getProfile = (name?: string): VoiceProfile => {
      if (!name) return localProfile!;
      const existing = profileCache.get(name);
      if (existing) return existing;
      const loaded = loadVoiceProfile(name);
      profileCache.set(name, loaded);
      profileCache.set(loaded.name, loaded);
      return loaded;
    };

    const pending: Array<{
      idx: number;
      id: string;
      cleanNarration: string;
      profile: VoiceProfile;
      speed: number;
      cfgStrength: number;
      nfeSteps: number;
      env: VoiceEnvironment;
      pauseAfterMs: number;
      audioCachePath: string;
      metaCachePath: string;
      tmpWavPath: string;
    }> = [];

    for (let idx = 0; idx < spec.scenes.length; idx++) {
      const scene = spec.scenes[idx];
      const cleanNarration = sanitizeNarrationDashes(scene.narration);
      const sceneProfile = getProfile(scene.voice);
      const sceneDelivery = normalizeDelivery(scene.delivery) ?? defaultDelivery;
      const preset = sceneDelivery ? DELIVERY_PRESETS[sceneDelivery] : undefined;
      const env = normalizeEnvironment(
        scene.environment || defaultEnvFlag || preset?.defaultEnv || "podcast"
      );

      const baseSpeed = preset?.speed ?? sceneProfile.speed ?? 0.96;
      const explicitSceneRate = scene.rate || explicitRateFlag || spec.rate;
      const speed = explicitSceneRate ? rateStringToSpeed(explicitSceneRate, baseSpeed) : baseSpeed;
      const cfgStrength = preset?.cfgStrength ?? sceneProfile.cfgStrength ?? 1.65;
      const nfeSteps = preset?.nfeSteps ?? sceneProfile.nfeSteps ?? 48;

      const pauseAfterMs =
        typeof scene.pauseAfterMs === "number"
          ? Math.min(scene.pauseAfterMs, idx === spec.scenes.length - 1 ? 420 : 200)
          : idx === spec.scenes.length - 1
            ? 380
            : 130;

      const refStat = fs.statSync(sceneProfile.refWav);
      const refSig = `${refStat.size}:${Math.round(refStat.mtimeMs)}:${sceneProfile.refText}`;
      const cacheKey = crypto
        .createHash("sha256")
        .update(
          `f5tts-v2|${sceneProfile.name}|${refSig}|${speed}|${cfgStrength}|${nfeSteps}|${env}|${cleanNarration}`
        )
        .digest("hex")
        .slice(0, 16);

      const audioCachePath = path.join(cacheDir, `${cacheKey}.audio`);
      const metaCachePath = path.join(cacheDir, `${cacheKey}.json`);

      if (fs.existsSync(audioCachePath) && fs.existsSync(metaCachePath)) {
        const cached = JSON.parse(fs.readFileSync(metaCachePath, "utf8")) as {
          durationMs: number;
          words: WordToken[];
        };
        console.log(`[harmora:tts] Cache hit scene ${idx + 1}/${spec.scenes.length}: ${scene.id} (env=${env})`);
        sceneArtifacts[idx] = {
          path: audioCachePath,
          pauseAfterMs,
          durationMs: cached.durationMs,
          words: restorePunctuation(cached.words, cleanNarration),
        };
      } else {
        pending.push({
          idx,
          id: scene.id,
          cleanNarration,
          profile: sceneProfile,
          speed,
          cfgStrength,
          nfeSteps,
          env,
          pauseAfterMs,
          audioCachePath,
          metaCachePath,
          tmpWavPath: path.join(cacheDir, `${cacheKey}.raw.wav`),
        });
      }
    }

    if (pending.length > 0) {
      const py = ensureVoiceEnvInstalled();
      const worker = resolveWorkerScript();
      const jobPath = path.join(cacheDir, `.f5tts-batch-${Date.now()}.json`);
      const jobPayload = {
        refWav: localProfile.refWav,
        refText: localProfile.refText,
        language,
        nfeSteps: localProfile.nfeSteps || 48,
        cfgStrength: localProfile.cfgStrength || 1.65,
        scenes: pending.map((p) => ({
          id: p.id,
          text: p.cleanNarration,
          speed: p.speed,
          cfgStrength: p.cfgStrength,
          nfeSteps: p.nfeSteps,
          refWav: p.profile.refWav,
          refText: p.profile.refText,
          outWav: p.tmpWavPath,
        })),
      };
      fs.writeFileSync(jobPath, JSON.stringify(jobPayload, null, 2));

      console.log(
        `[harmora:tts] Running local F5-TTS GPU batch for ${pending.length} scene(s)...`
      );
      let workerOutput: {
        device: string;
        peakVramMb: number;
        synthSec: number;
        alignSec: number;
        results: Array<{ id: string; durationMs: number; words: WordToken[] }>;
      };
      try {
        const res = spawnSync(py, [worker, "synthesize-batch", "--job", jobPath], {
          encoding: "utf8",
          maxBuffer: 50 * 1024 * 1024,
        });
        if (res.stderr && res.stderr.trim().length > 0) {
          process.stderr.write(res.stderr);
        }
        if (res.status !== 0) {
          throw new Error(`local-voice-worker.py failed (exit ${res.status}):\n${res.stderr || res.stdout}`);
        }
        const lines = (res.stdout || "")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const jsonLine = [...lines].reverse().find((l) => l.startsWith("{") && l.endsWith("}"));
        if (!jsonLine) {
          throw new Error(`Worker did not emit JSON result. stdout:\n${res.stdout}`);
        }
        workerOutput = JSON.parse(jsonLine);
      } finally {
        fs.rmSync(jobPath, { force: true });
      }

      console.log(
        `[harmora:tts] F5-TTS batch done on ${workerOutput.device} (peak VRAM ${workerOutput.peakVramMb} MB | synth ${workerOutput.synthSec}s | align ${workerOutput.alignSec}s)`
      );

      for (let i = 0; i < pending.length; i++) {
        const p = pending[i];
        const resItem = workerOutput.results[i];
        const tmpCleanPath = `${p.tmpWavPath}.trimmed.mp3`;
        const enc = spawnSync(
          "ffmpeg",
          ["-y", "-i", p.tmpWavPath, "-c:a", "libmp3lame", "-ar", "48000", "-b:a", "192k", "-f", "mp3", tmpCleanPath],
          { encoding: "utf8" }
        );
        fs.rmSync(p.tmpWavPath, { force: true });
        if (enc.status !== 0) {
          throw new Error(`FFmpeg MP3 encode failed for scene ${p.id}:\n${enc.stderr}`);
        }

        const rawDurationMs = probeDurationMs(tmpCleanPath);
        const rawWords = Array.isArray(resItem?.words) ? resItem.words : [];
        const maxWordEndMs = rawWords.length > 0 ? Math.max(...rawWords.map((w) => w.endMs)) : 0;
        const speechDurationMs = trimTrailingSilence(tmpCleanPath, rawDurationMs, maxWordEndMs + 45);

        // Apply Waveform studio podcast mastering OR requested physical acoustic environment!
        const mastered = applyVoiceEnvironment(tmpCleanPath, p.audioCachePath, p.env, {
          format: "mp3",
          bitrate: "192k",
        });
        fs.rmSync(tmpCleanPath, { force: true });

        const durationMs = mastered.durationMs;
        const clampedWords = rawWords
          .map((w) => ({
            text: w.text,
            startMs: Math.max(0, Math.min(speechDurationMs - 40, w.startMs)),
            endMs: Math.min(speechDurationMs, Math.max(w.startMs + 40, w.endMs)),
          }))
          .filter((w) => w.text.length > 0 && w.endMs > w.startMs);

        const finalWords =
          clampedWords.length > 0
            ? restorePunctuation(clampedWords, p.cleanNarration)
            : alignWordsProportionally(p.cleanNarration, speechDurationMs);

        const synthesized = { durationMs, words: finalWords };
        fs.writeFileSync(p.metaCachePath, JSON.stringify(synthesized));
        sceneArtifacts[p.idx] = {
          path: p.audioCachePath,
          pauseAfterMs: p.pauseAfterMs,
          durationMs,
          words: finalWords,
        };
      }
    }
  } else {
    // Synthesize in 2-wide batches with per-scene disk cache
    for (let start = 0; start < spec.scenes.length; start += 2) {
      const batch = spec.scenes.slice(start, start + 2);
      if (start > 0) await sleep(600);

      await Promise.all(
        batch.map(async (scene, offset) => {
          const idx = start + offset;
          const cleanNarration = sanitizeNarrationDashes(scene.narration);
          const sceneVoice = scene.voice || voice;
          const sceneRate = scene.rate || rate;
          const scenePitch = scene.pitch || pitch;
          const env = normalizeEnvironment(scene.environment || defaultEnvFlag || "podcast");
          const pauseAfterMs =
            typeof scene.pauseAfterMs === "number"
              ? Math.min(scene.pauseAfterMs, idx === spec.scenes.length - 1 ? 420 : 200)
              : idx === spec.scenes.length - 1
                ? 380
                : 130;

          const cacheKey = crypto
            .createHash("sha256")
            .update(`${provider}|${sceneVoice}|${sceneRate}|${scenePitch}|${env}|v2|${cleanNarration}`)
            .digest("hex")
            .slice(0, 16);

          const audioCachePath = path.join(cacheDir, `${cacheKey}.audio`);
          const metaCachePath = path.join(cacheDir, `${cacheKey}.json`);

          if (fs.existsSync(audioCachePath) && fs.existsSync(metaCachePath)) {
            const cached = JSON.parse(fs.readFileSync(metaCachePath, "utf8")) as {
              durationMs: number;
              words: WordToken[];
            };
            console.log(`[harmora:tts] Cache hit scene ${idx + 1}/${spec.scenes.length}: ${scene.id} (env=${env})`);
            sceneArtifacts[idx] = {
              path: audioCachePath,
              pauseAfterMs,
              durationMs: cached.durationMs,
              words: restorePunctuation(cached.words, cleanNarration),
            };
            return;
          }

          console.log(
            `[harmora:tts] Synthesizing scene ${idx + 1}/${spec.scenes.length}: ${scene.id} (rate=${sceneRate}, pitch=${scenePitch}, env=${env})`
          );
          const rawTempPath = `${audioCachePath}.raw.mp3`;
          let synthesized: { durationMs: number; words: WordToken[] };
          if (provider === "edge") {
            synthesized = await synthesizeEdge(cleanNarration, sceneVoice, sceneRate, scenePitch, rawTempPath);
          } else if (provider === "elevenlabs") {
            synthesized = await synthesizeElevenLabs(cleanNarration, sceneVoice, rawTempPath);
          } else if (provider === "openai") {
            synthesized = await synthesizeOpenAI(cleanNarration, sceneVoice, rawTempPath);
          } else if (provider === "gemini") {
            synthesized = await synthesizeGemini(cleanNarration, sceneVoice, rawTempPath);
          } else {
            throw new Error(`Unsupported TTS provider "${provider}".`);
          }

          const mastered = applyVoiceEnvironment(rawTempPath, audioCachePath, env, {
            format: "mp3",
            bitrate: "192k",
          });
          fs.rmSync(rawTempPath, { force: true });
          const finalResult = { durationMs: mastered.durationMs, words: synthesized.words };

          fs.writeFileSync(metaCachePath, JSON.stringify(finalResult));
          sceneArtifacts[idx] = {
            path: audioCachePath,
            pauseAfterMs,
            durationMs: finalResult.durationMs,
            words: finalResult.words,
          };
        })
      );
    }
  }

  const narrationPath = path.join(projectDir, "narration.mp3");
  concatAndNormalizeScenes(sceneArtifacts, narrationPath);
  const finalDurationMs = probeDurationMs(narrationPath);
  const totalFrames = Math.ceil((finalDurationMs / 1000) * FPS);

  const scenes: SceneTiming[] = [];
  const allWords: WordToken[] = [];
  let cursorMs = 0;
  let cursorFrame = 0;

  for (let i = 0; i < spec.scenes.length; i++) {
    const src = spec.scenes[i];
    const art = sceneArtifacts[i];
    const sceneStartMs = cursorMs;
    const sceneSpanMs = art.durationMs + art.pauseAfterMs;
    const sceneEndMs =
      i === spec.scenes.length - 1
        ? Math.max(sceneStartMs + art.durationMs, finalDurationMs)
        : sceneStartMs + sceneSpanMs;

    const startFrame = cursorFrame;
    const durationInFrames =
      i === spec.scenes.length - 1
        ? Math.max(15, totalFrames - startFrame)
        : Math.max(15, Math.round((sceneEndMs / 1000) * FPS) - startFrame);

    const shiftedWords: WordToken[] = art.words.map((w) => ({
      text: w.text,
      startMs: sceneStartMs + w.startMs,
      endMs: sceneStartMs + w.endMs,
    }));

    allWords.push(...shiftedWords);

    scenes.push({
      id: src.id,
      index: i,
      title: src.title,
      eyebrow: src.eyebrow,
      narration: sanitizeNarrationDashes(src.narration),
      startMs: sceneStartMs,
      endMs: sceneEndMs,
      startFrame,
      durationInFrames,
      pauseAfterMs: art.pauseAfterMs,
      words: shiftedWords,
    });

    cursorMs = sceneEndMs;
    cursorFrame = startFrame + durationInFrames;
  }

  const timing: TimingData = {
    slug: spec.slug,
    title: spec.title,
    topicTag: spec.topicTag,
    language,
    voice,
    provider,
    palette: spec.palette ?? "ink",
    accentColor: spec.accentColor,
    fps: FPS,
    width: WIDTH,
    height: HEIGHT,
    totalDurationMs: finalDurationMs,
    totalFrames,
    scenes,
    words: allWords,
  };

  const timingPath = path.join(projectDir, "timing.json");
  fs.writeFileSync(timingPath, JSON.stringify(timing, null, 2));

  const summaryLines = [
    `Duration: ${(finalDurationMs / 1000).toFixed(2)}s (${totalFrames}f @ ${FPS}fps) | Words: ${allWords.length} | Voice: ${voice} (${provider})`,
    ...scenes.map((sc, i) => {
      const src = spec.scenes[i];
      const sRate = src?.rate || rate;
      const sPitch = src?.pitch || pitch;
      const sec = ((sc.endMs - sc.startMs) / 1000).toFixed(2);
      const endF = sc.startFrame + sc.durationInFrames;
      return `[${sc.id}] ${sc.startFrame}..${endF}f (${sec}s) | ${sc.words.length}w | rate=${sRate} pitch=${sPitch}`;
    }),
  ];
  const summaryPath = path.join(projectDir, "timing-summary.txt");
  fs.writeFileSync(summaryPath, summaryLines.join("\n") + "\n");

  console.log(
    `[harmora:tts] Done in ${((Date.now() - tStart) / 1000).toFixed(2)}s -> ${(finalDurationMs / 1000).toFixed(2)}s (${totalFrames} frames, ${allWords.length} words)`
  );
  for (const line of summaryLines.slice(1)) {
    console.log(`[harmora:tts]   ${line}`);
  }
  console.log(`[harmora:tts] Audio:   ${narrationPath}`);
  console.log(`[harmora:tts] Timing:  ${timingPath}`);
  console.log(`[harmora:tts] Summary: ${summaryPath}`);
}

main().catch((err) => {
  console.error("[harmora:tts] Error:", err);
  process.exit(1);
});

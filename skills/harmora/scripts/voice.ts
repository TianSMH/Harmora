import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getStringFlag, hasFlag, parseArgs, probeDurationMs } from "./shared";
import {
  DELIVERY_PRESETS,
  VOICE_ENVIRONMENTS,
  applyVoiceEnvironment,
  normalizeDelivery,
  normalizeEnvironment,
} from "./voice-fx";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface VoiceProfile {
  name: string;
  dir: string;
  refWav: string;
  refText: string;
  durationSec: number;
  language: string;
  speed: number;
  nfeSteps: number;
  cfgStrength: number;
  createdAt: string;
}

export function resolveVoiceEnvDir(): string {
  if (process.env.HARMORA_VOICE_ENV && process.env.HARMORA_VOICE_ENV.trim().length > 0) {
    return path.resolve(process.env.HARMORA_VOICE_ENV);
  }
  return path.join(os.homedir(), ".cache", "harmora", "voice-env");
}

export function resolveVoicePython(): string {
  const envDir = resolveVoiceEnvDir();
  return process.platform === "win32"
    ? path.join(envDir, "Scripts", "python.exe")
    : path.join(envDir, "bin", "python");
}

export function resolveVoicesDir(): string {
  if (process.env.HARMORA_VOICES_DIR && process.env.HARMORA_VOICES_DIR.trim().length > 0) {
    return path.resolve(process.env.HARMORA_VOICES_DIR);
  }
  if (process.env.HARMORA_SKILL_DIR && process.env.HARMORA_SKILL_DIR.trim().length > 0) {
    return path.resolve(process.env.HARMORA_SKILL_DIR, "..", "..", "harmora-voices");
  }
  return path.resolve(process.cwd(), "harmora-voices");
}

export function resolveWorkerScript(): string {
  const localSameDir = path.join(__dirname, "local-voice-worker.py");
  if (fs.existsSync(localSameDir)) return localSameDir;
  if (process.env.HARMORA_SKILL_DIR) {
    const inSkill = path.join(process.env.HARMORA_SKILL_DIR, "scripts", "local-voice-worker.py");
    if (fs.existsSync(inSkill)) return inSkill;
  }
  throw new Error(`local-voice-worker.py not found near ${__dirname}`);
}

export function sanitizeProfileName(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!clean) throw new Error(`Invalid voice profile name: "${raw}"`);
  return clean;
}

export function getDefaultVoiceName(): string | undefined {
  const defaultFile = path.join(resolveVoicesDir(), "default-voice.txt");
  if (!fs.existsSync(defaultFile)) return undefined;
  const val = fs.readFileSync(defaultFile, "utf8").trim();
  return val.length > 0 ? val : undefined;
}

export function setDefaultVoiceName(name: string): void {
  const voicesDir = resolveVoicesDir();
  fs.mkdirSync(voicesDir, { recursive: true });
  fs.writeFileSync(path.join(voicesDir, "default-voice.txt"), `${name}\n`, "utf8");
}

export function listVoiceProfiles(): VoiceProfile[] {
  const voicesDir = resolveVoicesDir();
  if (!fs.existsSync(voicesDir)) return [];
  const profiles: VoiceProfile[] = [];
  for (const entry of fs.readdirSync(voicesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const profPath = path.join(voicesDir, entry.name, "profile.json");
    const refWav = path.join(voicesDir, entry.name, "ref.wav");
    if (!fs.existsSync(profPath) || !fs.existsSync(refWav)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(profPath, "utf8")) as Omit<
        VoiceProfile,
        "dir" | "refWav"
      >;
      profiles.push({
        ...parsed,
        name: parsed.name || entry.name,
        dir: path.join(voicesDir, entry.name),
        refWav,
      });
    } catch {
      // Skip malformed profile
    }
  }
  return profiles.sort((a, b) => a.name.localeCompare(b.name));
}

export function loadVoiceProfile(explicitName?: string): VoiceProfile {
  const voicesDir = resolveVoicesDir();
  const profiles = listVoiceProfiles();
  if (profiles.length === 0) {
    throw new Error(
      `No personal voice profiles found in ${voicesDir}.\n` +
        `Record a clean 10-14s clip and register it with:\n` +
        `  node skills/harmora/scripts/harmora.mjs voice add "./harmora-voices/raw.wav" --name my-voice`
    );
  }

  let targetName = explicitName?.trim();
  if (!targetName || targetName === "default" || targetName === "auto") {
    targetName = getDefaultVoiceName() || profiles[0].name;
  }

  const normalized = sanitizeProfileName(targetName);
  const found = profiles.find((p) => p.name === normalized);
  if (!found) {
    throw new Error(
      `Voice profile "${targetName}" not found in ${voicesDir}. Available: ${profiles
        .map((p) => p.name)
        .join(", ")}`
    );
  }
  return found;
}

export function rateStringToSpeed(rate: string | undefined, baseSpeed = 1.0): number {
  if (!rate || !rate.trim()) return baseSpeed;
  const trimmed = rate.trim();
  if (trimmed.endsWith("%")) {
    const pct = parseFloat(trimmed.slice(0, -1));
    if (!Number.isNaN(pct)) {
      return Math.max(0.7, Math.min(1.4, Number((baseSpeed * (1 + pct / 100)).toFixed(3))));
    }
  }
  const num = parseFloat(trimmed);
  if (!Number.isNaN(num) && num >= 0.5 && num <= 2.0) {
    return Math.max(0.7, Math.min(1.4, num));
  }
  return baseSpeed;
}

export function ensureVoiceEnvInstalled(): string {
  const py = resolveVoicePython();
  if (!fs.existsSync(py)) {
    throw new Error(
      `Local voice environment not installed at ${resolveVoiceEnvDir()}.\n` +
        `Run once: node skills/harmora/scripts/harmora.mjs voice setup`
    );
  }
  return py;
}

function runWorkerJson<T>(args: string[]): T {
  const py = ensureVoiceEnvInstalled();
  const worker = resolveWorkerScript();
  const res = spawnSync(py, [worker, ...args], {
    encoding: "utf8",
    maxBuffer: 25 * 1024 * 1024,
  });
  if (res.stderr && res.stderr.trim().length > 0) {
    process.stderr.write(res.stderr);
  }
  if (res.status !== 0) {
    throw new Error(
      `local-voice-worker.py failed (exit ${res.status}):\n${res.stderr || res.stdout}`
    );
  }
  const lines = (res.stdout || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const jsonLine = [...lines].reverse().find((l) => l.startsWith("{") && l.endsWith("}"));
  if (!jsonLine) {
    throw new Error(`Worker did not return JSON payload. stdout:\n${res.stdout}`);
  }
  return JSON.parse(jsonLine) as T;
}

function cmdSetup(force: boolean): void {
  const envDir = resolveVoiceEnvDir();
  const py = resolveVoicePython();

  if (force || !fs.existsSync(py)) {
    console.log(`[harmora:voice] Setting up isolated Python 3.11 CUDA env at ${envDir}...`);
    const venv = spawnSync("uv", ["venv", "--python", "3.11", envDir, "--seed"], {
      stdio: "inherit",
    });
    if (venv.status !== 0) {
      throw new Error("Failed to create Python 3.11 venv via `uv`. Ensure `uv` is installed.");
    }

    console.log("[harmora:voice] Installing PyTorch CUDA (cu124)...");
    const torchRes = spawnSync(
      "uv",
      [
        "pip",
        "install",
        "--python",
        py,
        "--no-cache",
        "--index-url",
        "https://download.pytorch.org/whl/cu124",
        "torch",
        "torchaudio",
      ],
      { stdio: "inherit" }
    );
    if (torchRes.status !== 0) {
      throw new Error("Failed to install PyTorch CUDA.");
    }

    console.log("[harmora:voice] Installing f5-tts, faster-whisper, soundfile, pedalboard, and earshot...");
    const depsRes = spawnSync(
      "uv",
      [
        "pip",
        "install",
        "--python",
        py,
        "--no-cache",
        "f5-tts",
        "faster-whisper",
        "soundfile",
        "pedalboard",
        "earshot @ git+https://github.com/Leonxlnx/earshot",
      ],
      { stdio: "inherit" }
    );
    if (depsRes.status !== 0) {
      throw new Error("Failed to install f5-tts / faster-whisper.");
    }
  }

  const health = runWorkerJson<{
    ok: boolean;
    cuda: boolean;
    gpu: string;
    vramMb: number;
    torch: string;
    python: string;
  }>(["health"]);
  console.log(
    `[harmora:voice] Environment ready! Python ${health.python} | PyTorch ${health.torch} | CUDA=${health.cuda} (${health.gpu}, ${health.vramMb} MB VRAM)`
  );
}

function cleanReferenceAudio(inputPath: string, outWav: string, denoise = false): number {
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Input voice file not found: ${inputPath}`);
  }
  fs.mkdirSync(path.dirname(outWav), { recursive: true });

  const tmpCleaned = `${outWav}.tmp.wav`;
  // Preserve full studio bandwidth (never hard-lowpass clean mics!). Only run afftdn when --denoise is explicitly requested.
  const filters = [
    "highpass=f=65:poles=2",
    ...(denoise ? ["afftdn=nf=-26"] : []),
    "silenceremove=start_periods=1:start_duration=0.04:start_threshold=-45dB",
    "areverse",
    "silenceremove=start_periods=1:start_duration=0.04:start_threshold=-45dB",
    "areverse",
    "loudnorm=I=-17:TP=-1.5:LRA=8",
  ];
  const filterChain = filters.join(",");

  const ff = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      inputPath,
      "-vn",
      "-af",
      filterChain,
      "-ac",
      "1",
      "-ar",
      "24000",
      "-c:a",
      "pcm_s16le",
      tmpCleaned,
    ],
    { encoding: "utf8" }
  );

  if (ff.status !== 0 || !fs.existsSync(tmpCleaned)) {
    throw new Error(`FFmpeg failed cleaning reference audio:\n${ff.stderr}`);
  }

  let durMs = probeDurationMs(tmpCleaned);
  if (durMs > 11_700) {
    console.warn(
      `[harmora:voice] Reference clip is ${(durMs / 1000).toFixed(1)}s (>11.7s). F5-TTS hard-clips >12s refs, so trimming cleanly to 11.4s...`
    );
    const trim = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        tmpCleaned,
        "-t",
        "11.4",
        "-af",
        "afade=t=out:st=11.15:d=0.25",
        "-ac",
        "1",
        "-ar",
        "24000",
        "-c:a",
        "pcm_s16le",
        outWav,
      ],
      { encoding: "utf8" }
    );
    fs.rmSync(tmpCleaned, { force: true });
    if (trim.status !== 0) {
      throw new Error(`FFmpeg trim failed:\n${trim.stderr}`);
    }
    durMs = probeDurationMs(outWav);
  } else {
    fs.renameSync(tmpCleaned, outWav);
  }

  if (durMs < 3_500) {
    console.warn(
      `[harmora:voice] Warning: reference clip is only ${(durMs / 1000).toFixed(1)}s. For the best voice clone, 7–11 seconds is ideal.`
    );
  }
  return durMs;
}

function cmdAdd(
  inputPath: string,
  nameRaw: string,
  explicitText: string | undefined,
  language: string,
  speed: number,
  nfeSteps: number,
  cfgStrength: number,
  denoise: boolean,
  makeDefault: boolean
): void {
  const name = sanitizeProfileName(nameRaw);
  const voicesDir = resolveVoicesDir();
  const profileDir = path.join(voicesDir, name);
  const refWav = path.join(profileDir, "ref.wav");

  console.log(`[harmora:voice] Cleaning & normalizing voice sample (denoise=${denoise}) -> ${refWav}`);
  const durMs = cleanReferenceAudio(path.resolve(inputPath), refWav, denoise);
  const durationSec = Number((durMs / 1000).toFixed(2));

  let refText = explicitText?.trim() || "";
  if (!refText) {
    console.log(`[harmora:voice] Auto-transcribing reference clip with local faster-whisper...`);
    const tr = runWorkerJson<{ text: string; language: string }>([
      "transcribe",
      "--audio",
      refWav,
      "--language",
      language,
    ]);
    refText = tr.text.trim();
    if (!refText) {
      throw new Error(
        "Auto-transcription returned empty text. Re-run with --text \"exact words spoken in your clip\"."
      );
    }
  }

  const profileData = {
    name,
    refText,
    durationSec,
    language,
    speed,
    nfeSteps,
    cfgStrength,
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(profileDir, "profile.json"), JSON.stringify(profileData, null, 2));

  if (makeDefault || !getDefaultVoiceName()) {
    setDefaultVoiceName(name);
  }

  console.log(`[harmora:voice] Saved personal voice profile "${name}" (${durationSec}s)`);
  console.log(`[harmora:voice] Transcript: "${refText}"`);
  console.log(
    `[harmora:voice] Tip: If any word in the transcript looks slightly off, edit ${path.join(profileDir, "profile.json")}`
  );
  console.log(
    `[harmora:voice] Preview it now:\n  node skills/harmora/scripts/harmora.mjs voice test --name ${name}`
  );
}

function cmdList(): void {
  const profiles = listVoiceProfiles();
  const def = getDefaultVoiceName();
  if (profiles.length === 0) {
    console.log(`[harmora:voice] No personal voice profiles yet in ${resolveVoicesDir()}.`);
    console.log(
      `Add one with: node skills/harmora/scripts/harmora.mjs voice add "./my-voice.wav" --name my-voice`
    );
    return;
  }
  console.log(`Personal Voice Profiles (${resolveVoicesDir()}):`);
  for (const p of profiles) {
    const tag = p.name === def ? " [default]" : "";
    const snippet = p.refText.length > 72 ? `${p.refText.slice(0, 69)}...` : p.refText;
    console.log(`  - ${p.name}${tag} | ${p.durationSec}s | speed=${p.speed} | "${snippet}"`);
  }
}

function cmdTest(
  explicitName?: string,
  text?: string,
  speedOverride?: number,
  deliveryRaw?: string,
  envRaw?: string,
  explicitOut?: string
): void {
  const profile = loadVoiceProfile(explicitName);
  const delivery = normalizeDelivery(deliveryRaw);
  const preset = delivery ? DELIVERY_PRESETS[delivery] : undefined;
  const env = normalizeEnvironment(envRaw || preset?.defaultEnv || "podcast");

  const sampleText =
    text?.trim() ||
    "Honestly, once you hear how a proper studio microphone chain opens up a voice, it is really hard to go back. Everything just feels warmer, calmer, and way more human.";

  const rawWav = path.join(profile.dir, ".test-raw.wav");
  const outMp3 = explicitOut
    ? path.resolve(explicitOut)
    : path.join(profile.dir, env === "podcast" ? "test-preview.mp3" : `test-${env}.mp3`);
  const jobPath = path.join(profile.dir, ".test-job.json");

  const job = {
    refWav: profile.refWav,
    refText: profile.refText,
    language: profile.language || "en",
    nfeSteps: preset?.nfeSteps ?? profile.nfeSteps ?? 48,
    cfgStrength: preset?.cfgStrength ?? profile.cfgStrength ?? 1.65,
    scenes: [
      {
        id: "preview",
        text: sampleText,
        speed: speedOverride ?? preset?.speed ?? profile.speed ?? 0.96,
        outWav: rawWav,
      },
    ],
  };

  fs.writeFileSync(jobPath, JSON.stringify(job, null, 2));
  try {
    console.log(
      `[harmora:voice] Synthesizing preview with voice "${profile.name}" (delivery=${delivery ?? "default"}, env=${env})...`
    );
    const result = runWorkerJson<{
      device: string;
      peakVramMb: number;
      synthSec: number;
      alignSec: number;
      results: Array<{
        id: string;
        durationMs: number;
        words: Array<{ text: string; startMs: number; endMs: number }>;
      }>;
    }>(["synthesize-batch", "--job", jobPath]);

    const mastered = applyVoiceEnvironment(rawWav, outMp3, env, { format: "mp3", bitrate: "192k" });
    const item = result.results[0];
    console.log(
      `[harmora:voice] Preview ready -> ${outMp3}\n` +
        `  Environment: ${mastered.environment} | Duration: ${(mastered.durationMs / 1000).toFixed(2)}s | Words aligned: ${item.words.length}\n` +
        `  Device: ${result.device} | Peak VRAM: ${result.peakVramMb} MB | Synth: ${result.synthSec}s | Align: ${result.alignSec}s`
    );
  } finally {
    fs.rmSync(jobPath, { force: true });
    fs.rmSync(rawWav, { force: true });
  }
}

function cmdFx(inputPath: string, envRaw: string, outPath?: string): void {
  const absIn = path.resolve(inputPath);
  if (!fs.existsSync(absIn)) throw new Error(`Input audio not found: ${absIn}`);
  const env = normalizeEnvironment(envRaw);
  const absOut = outPath
    ? path.resolve(outPath)
    : path.join(path.dirname(absIn), `${path.basename(absIn, path.extname(absIn))}-${env}.mp3`);
  const res = applyVoiceEnvironment(absIn, absOut, env);
  console.log(
    `[harmora:voice] Applied "${res.environment}" acoustic environment -> ${absOut} (${(res.durationMs / 1000).toFixed(2)}s)`
  );
}

function printVoiceUsage(): void {
  console.log(`Harmora Personal Voice CLI (Local F5-TTS + Whisper + Studio Podcast & Acoustic FX)

Usage:
  node skills/harmora/scripts/harmora.mjs voice setup [--force]
  node skills/harmora/scripts/harmora.mjs voice add <audio-file> --name <name> [--text "..."] [--lang en] [--speed 0.96] [--nfe 48] [--cfg 1.65] [--denoise] [--default]
  node skills/harmora/scripts/harmora.mjs voice list
  node skills/harmora/scripts/harmora.mjs voice default <name>
  node skills/harmora/scripts/harmora.mjs voice test [--name <name>] [--text "..."] [--delivery podcast|excited|intimate|dramatic] [--env <env>] [--out <file.mp3>]
  node skills/harmora/scripts/harmora.mjs voice fx <audio-file> --env <env> [--out <file.mp3>]

Environments:
  ${VOICE_ENVIRONMENTS.join(", ")}
`);
}

function main(): void {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const sub = positional[0];

  if (!sub || hasFlag(flags, "help") || hasFlag(flags, "h")) {
    printVoiceUsage();
    return;
  }

  if (sub === "setup") {
    cmdSetup(hasFlag(flags, "force"));
    return;
  }

  if (sub === "add") {
    const input = positional[1] || getStringFlag(flags, "input") || getStringFlag(flags, "file");
    const name = getStringFlag(flags, "name") || positional[2];
    if (!input || !name) {
      throw new Error("Usage: harmora.mjs voice add <audio-file> --name <profile-name>");
    }
    const speedVal = getStringFlag(flags, "speed");
    const nfeVal = getStringFlag(flags, "nfe");
    const cfgVal = getStringFlag(flags, "cfg");
    cmdAdd(
      input,
      name,
      getStringFlag(flags, "text"),
      getStringFlag(flags, "lang") || "en",
      speedVal ? parseFloat(speedVal) || 0.96 : 0.96,
      nfeVal ? parseInt(nfeVal, 10) || 48 : 48,
      cfgVal ? parseFloat(cfgVal) || 1.65 : 1.65,
      hasFlag(flags, "denoise"),
      hasFlag(flags, "default")
    );
    return;
  }

  if (sub === "list") {
    cmdList();
    return;
  }

  if (sub === "default") {
    const target = positional[1] || getStringFlag(flags, "name");
    if (!target) throw new Error("Usage: harmora.mjs voice default <profile-name>");
    const profile = loadVoiceProfile(target);
    setDefaultVoiceName(profile.name);
    console.log(`[harmora:voice] Default personal voice set to "${profile.name}".`);
    return;
  }

  if (sub === "test") {
    const speedStr = getStringFlag(flags, "speed");
    cmdTest(
      getStringFlag(flags, "name") || positional[1],
      getStringFlag(flags, "text"),
      speedStr ? parseFloat(speedStr) : undefined,
      getStringFlag(flags, "delivery"),
      getStringFlag(flags, "env") || getStringFlag(flags, "environment"),
      getStringFlag(flags, "out")
    );
    return;
  }

  if (sub === "fx") {
    const input = positional[1] || getStringFlag(flags, "input") || getStringFlag(flags, "file");
    const envName = getStringFlag(flags, "env") || getStringFlag(flags, "environment") || "podcast";
    if (!input) throw new Error("Usage: harmora.mjs voice fx <audio-file> --env <environment> [--out <file.mp3>]");
    cmdFx(input, envName, getStringFlag(flags, "out"));
    return;
  }

  throw new Error(`Unknown voice subcommand "${sub}". Run with --help for usage.`);
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectEntry) {
  try {
    main();
  } catch (err) {
    console.error("[harmora:voice] Error:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

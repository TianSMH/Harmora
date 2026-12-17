import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getStringFlag, hasFlag, parseArgs } from "./shared";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface VideoSpecs {
  width: number;
  height: number;
  aspectRatio: string;
  orientation: "portrait" | "landscape" | "square";
  fps: number;
  durationSec: number;
  totalFrames: number;
  codec: string;
  bitrateKbps: number | null;
}

interface AudioSpecs {
  codec: string;
  sampleRate: number;
  channels: number;
  durationSec: number;
  meanVolumeDb: number | null;
  maxVolumeDb: number | null;
}

interface ShotSegment {
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  startFrame: number;
  endFrame: number;
  durationFrames: number;
}

interface CutEvent {
  timeSec: number;
  frame: number;
  score: number | null;
}

interface SilenceWindow {
  startSec: number;
  endSec: number;
  durationSec: number;
  startFrame: number;
  endFrame: number;
}

interface OnsetEvent {
  timeSec: number;
  frame: number;
  strength: number;
}

interface BeatEvent {
  index: number;
  bar?: number;
  beatInBar?: number;
  timeSec: number;
  frame: number;
  strength: number;
  isDownbeat: boolean;
}

interface DownbeatEvent {
  bar: number;
  timeSec: number;
  frame: number;
  energy?: number;
}

interface PhraseEvent {
  index: number;
  label: string;
  startBar: number;
  endBar: number;
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  energy: number;
}

interface MusicalKeyTelemetry {
  root: string;
  rootSemitone: number;
  rootMidi?: number;
  mode: "major" | "minor" | "dorian";
  label?: string;
  confidence?: number;
  scaleIntervals?: number[];
  scaleSemitones?: number[];
  scaleNames?: string[];
}

interface BeatAnalysisResult {
  version: number;
  bpm: number | null;
  bpmConfidence?: number;
  beatIntervalSec: number | null;
  barSec?: number | null;
  musicalKey?: MusicalKeyTelemetry | null;
  scale?: string[];
  beats: BeatEvent[];
  downbeats: DownbeatEvent[];
  phrases: PhraseEvent[];
  drops: Array<{ bar: number; timeSec: number; frame: number; deltaEnergy: number }>;
  onsets: OnsetEvent[];
}

function printUsage(): void {
  console.log(`Harmora Reference Ingestion & Telemetry (Native Video Watch Prep)

Usage:
  node skills/harmora/scripts/harmora.mjs ref <url-or-file> [options]

Options:
  --slug <name>                  Folder slug inside ./harmora-refs/ (auto-derived if omitted)
  --out <dir>                    Explicit output directory (overrides ./harmora-refs/<slug>)
  --cut-threshold <0.10..0.80>   FFmpeg scene-change threshold (default: 0.28)
  --max-dim <px>                 Max longer-side px for watch-ready ref.mp4 (default: 1280)
  --max-height <px>              Optional explicit height cap for watch-ready ref.mp4
  --fps <n>                      Override target FPS used when computing frame indices
  --keep-original                Keep untouched downloaded source as ref-source.mp4
  --cookies <file>               Pass cookies file to yt-dlp
  --cookies-from-browser <name>  Pass browser profile to yt-dlp (e.g. chrome, edge, firefox)
`);
}

function isHttpUrl(input: string): boolean {
  return /^https?:\/\//i.test(input.trim());
}

function slugify(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return cleaned || `ref-${Date.now()}`;
}

function deriveSlug(input: string): string {
  if (isHttpUrl(input)) {
    try {
      const u = new URL(input);
      const hostTag = u.hostname.replace(/^www\./i, "").split(".")[0] || "web";
      const segments = u.pathname.split("/").filter(Boolean);
      const lastSeg = segments[segments.length - 1] || u.searchParams.get("v") || "clip";
      return slugify(`${hostTag}-${lastSeg}`);
    } catch {
      return slugify(input);
    }
  }
  const base = path.basename(input, path.extname(input));
  return slugify(base);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function formatAspectRatio(w: number, h: number): string {
  const ratio = w / Math.max(1, h);
  if (Math.abs(ratio - 9 / 16) < 0.03) return "9:16";
  if (Math.abs(ratio - 16 / 9) < 0.03) return "16:9";
  if (Math.abs(ratio - 4 / 5) < 0.03) return "4:5";
  if (Math.abs(ratio - 1) < 0.03) return "1:1";
  const g = gcd(w, h);
  return `${Math.round(w / g)}:${Math.round(h / g)}`;
}

function parseFrameRate(rateStr?: string): number {
  if (!rateStr) return 30;
  if (rateStr.includes("/")) {
    const [numStr, denStr] = rateStr.split("/");
    const num = parseFloat(numStr);
    const den = parseFloat(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
      return Number((num / den).toFixed(3));
    }
  }
  const parsed = parseFloat(rateStr);
  return Number.isFinite(parsed) && parsed > 0 ? Number(parsed.toFixed(3)) : 30;
}

function probeMedia(filePath: string): {
  durationSec: number;
  sizeBytes: number;
  video: VideoSpecs | null;
  audio: AudioSpecs | null;
} {
  const res = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ],
    { encoding: "utf8" }
  );

  if (res.status !== 0) {
    throw new Error(`ffprobe failed for ${filePath}:\n${res.stderr || res.stdout}`);
  }

  const parsed = JSON.parse(res.stdout) as {
    format?: { duration?: string; bit_rate?: string; size?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      duration?: string;
      bit_rate?: string;
      sample_rate?: string;
      channels?: number;
    }>;
  };

  const streams = parsed.streams ?? [];
  const vStream = streams.find((s) => s.codec_type === "video");
  const aStream = streams.find((s) => s.codec_type === "audio");

  const durationSec = Number(
    (
      parseFloat(parsed.format?.duration ?? vStream?.duration ?? aStream?.duration ?? "0") || 0
    ).toFixed(3)
  );
  const sizeBytes =
    parseInt(parsed.format?.size ?? "0", 10) ||
    (fs.existsSync(filePath) ? fs.statSync(filePath).size : 0);

  let video: VideoSpecs | null = null;
  if (vStream && vStream.width && vStream.height) {
    const fps = parseFrameRate(
      vStream.avg_frame_rate && vStream.avg_frame_rate !== "0/0"
        ? vStream.avg_frame_rate
        : vStream.r_frame_rate
    );
    const w = vStream.width;
    const h = vStream.height;
    const orientation: VideoSpecs["orientation"] =
      h > w ? "portrait" : w > h ? "landscape" : "square";
    const br = parseInt(vStream.bit_rate ?? parsed.format?.bit_rate ?? "0", 10);
    video = {
      width: w,
      height: h,
      aspectRatio: formatAspectRatio(w, h),
      orientation,
      fps,
      durationSec,
      totalFrames: Math.max(1, Math.round(durationSec * fps)),
      codec: vStream.codec_name ?? "unknown",
      bitrateKbps: br > 0 ? Math.round(br / 1000) : null,
    };
  }

  let audio: AudioSpecs | null = null;
  if (aStream) {
    audio = {
      codec: aStream.codec_name ?? "unknown",
      sampleRate: parseInt(aStream.sample_rate ?? "44100", 10) || 44100,
      channels: aStream.channels ?? 2,
      durationSec: Number((parseFloat(aStream.duration ?? "") || durationSec).toFixed(3)),
      meanVolumeDb: null,
      maxVolumeDb: null,
    };
  }

  return { durationSec, sizeBytes, video, audio };
}

function downloadWithYtDlp(
  url: string,
  destPath: string,
  cookiesFile?: string,
  cookiesBrowser?: string
): void {
  const check = spawnSync("yt-dlp", ["--version"], { encoding: "utf8" });
  if (check.error || check.status !== 0) {
    throw new Error(
      "yt-dlp is required to ingest URLs, but it was not found on PATH. Install it (e.g. `uv tool install yt-dlp` or `winget install yt-dlp.yt-dlp`) or pass a local .mp4 path."
    );
  }

  const args = [
    "--no-playlist",
    "--no-warnings",
    "-f",
    "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
    "--merge-output-format",
    "mp4",
    "-o",
    destPath,
  ];
  if (cookiesFile) {
    args.push("--cookies", path.resolve(cookiesFile));
  } else if (cookiesBrowser) {
    args.push("--cookies-from-browser", cookiesBrowser);
  }
  args.push(url);

  console.log(`[harmora:ref] Downloading reference via yt-dlp...`);
  const dl = spawnSync("yt-dlp", args, { stdio: "inherit" });
  if (dl.status !== 0 || !fs.existsSync(destPath)) {
    throw new Error(
      `yt-dlp failed to download ${url} (exit ${dl.status}). If the platform requires login, retry with --cookies-from-browser chrome or --cookies <file>.`
    );
  }
}

function prepareWatchCopy(
  srcPath: string,
  destPath: string,
  specs: VideoSpecs,
  sizeBytes: number,
  maxDim: number,
  explicitMaxHeight?: number
): { transcoded: boolean } {
  const needsResize = explicitMaxHeight
    ? specs.height > explicitMaxHeight
    : Math.max(specs.width, specs.height) > maxDim;
  const isCleanMp4 =
    path.extname(srcPath).toLowerCase() === ".mp4" &&
    specs.codec.toLowerCase() === "h264" &&
    sizeBytes <= 18 * 1024 * 1024;

  if (!needsResize && isCleanMp4) {
    if (path.resolve(srcPath) !== path.resolve(destPath)) {
      fs.copyFileSync(srcPath, destPath);
    }
    return { transcoded: false };
  }

  const scaleFilter = explicitMaxHeight
    ? `scale=-2:'min(${explicitMaxHeight},ih)'`
    : `scale='if(gte(iw,ih),min(${maxDim},iw),-2)':'if(gte(iw,ih),-2,min(${maxDim},ih))'`;

  const ffArgs = [
    "-y",
    "-i",
    srcPath,
    "-vf",
    scaleFilter,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "24",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    destPath,
  ];

  console.log(`[harmora:ref] Preparing watch-ready ref.mp4...`);
  const res = spawnSync("ffmpeg", ffArgs, { encoding: "utf8" });
  if (res.status !== 0) {
    throw new Error(`ffmpeg watch-copy transcode failed:\n${res.stderr}`);
  }
  return { transcoded: true };
}

function detectShotCuts(
  videoPath: string,
  fps: number,
  durationSec: number,
  threshold: number
): { cuts: CutEvent[]; shots: ShotSegment[] } {
  const vf = `select='gt(scene,${threshold.toFixed(2)})',showinfo`;
  const res = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", videoPath, "-vf", vf, "-an", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
  );

  const output = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
  const rawTimes: number[] = [];
  const regex = /pts_time:\s*([0-9]+(?:\.[0-9]+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(output)) !== null) {
    const t = parseFloat(match[1]);
    if (Number.isFinite(t) && t > 0.15 && t < durationSec - 0.1) {
      rawTimes.push(t);
    }
  }

  rawTimes.sort((a, b) => a - b);

  // Deduplicate rapid flash frames within 0.25s
  const minGapSec = 0.25;
  const cuts: CutEvent[] = [];
  for (const t of rawTimes) {
    const prev = cuts[cuts.length - 1];
    if (!prev || t - prev.timeSec >= minGapSec) {
      cuts.push({
        timeSec: Number(t.toFixed(3)),
        frame: Math.round(t * fps),
        score: null,
      });
    }
  }

  const boundaries = [0, ...cuts.map((c) => c.timeSec), durationSec];
  const shots: ShotSegment[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const startSec = Number(boundaries[i].toFixed(3));
    const endSec = Number(boundaries[i + 1].toFixed(3));
    const segDur = Math.max(0.033, Number((endSec - startSec).toFixed(3)));
    const startFrame = Math.round(startSec * fps);
    const endFrame = Math.max(startFrame + 1, Math.round(endSec * fps));
    shots.push({
      index: i + 1,
      startSec,
      endSec,
      durationSec: segDur,
      startFrame,
      endFrame,
      durationFrames: endFrame - startFrame,
    });
  }

  return { cuts, shots };
}

function detectAudioVolumeAndSilences(
  mediaPath: string,
  fps: number,
  durationSec: number
): {
  meanVolumeDb: number | null;
  maxVolumeDb: number | null;
  silences: SilenceWindow[];
} {
  const res = spawnSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-i",
      mediaPath,
      "-vn",
      "-af",
      "silencedetect=noise=-35dB:d=0.14,volumedetect",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );

  const stderr = res.stderr ?? "";
  const meanMatch = stderr.match(/mean_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/i);
  const maxMatch = stderr.match(/max_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/i);

  const silences: SilenceWindow[] = [];
  let pendingStart: number | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    const startM = line.match(/silence_start:\s*([0-9]+(?:\.[0-9]+)?)/);
    if (startM) {
      pendingStart = parseFloat(startM[1]);
      continue;
    }
    const endM = line.match(
      /silence_end:\s*([0-9]+(?:\.[0-9]+)?)\s*\|\s*silence_duration:\s*([0-9]+(?:\.[0-9]+)?)/
    );
    if (endM) {
      const endSec = parseFloat(endM[1]);
      const durSec = parseFloat(endM[2]);
      const startSec = pendingStart !== null ? pendingStart : Math.max(0, endSec - durSec);
      pendingStart = null;
      if (Number.isFinite(startSec) && Number.isFinite(endSec) && durSec >= 0.14) {
        silences.push({
          startSec: Number(startSec.toFixed(3)),
          endSec: Number(endSec.toFixed(3)),
          durationSec: Number(durSec.toFixed(3)),
          startFrame: Math.round(startSec * fps),
          endFrame: Math.round(endSec * fps),
        });
      }
    }
  }
  if (pendingStart !== null && durationSec - pendingStart >= 0.14) {
    const durSec = durationSec - pendingStart;
    silences.push({
      startSec: Number(pendingStart.toFixed(3)),
      endSec: Number(durationSec.toFixed(3)),
      durationSec: Number(durSec.toFixed(3)),
      startFrame: Math.round(pendingStart * fps),
      endFrame: Math.round(durationSec * fps),
    });
  }

  return {
    meanVolumeDb: meanMatch ? parseFloat(meanMatch[1]) : null,
    maxVolumeDb: maxMatch ? parseFloat(maxMatch[1]) : null,
    silences,
  };
}

function resolveVoicePythonOrNull(): string | null {
  const envDir =
    process.env.HARMORA_VOICE_ENV && process.env.HARMORA_VOICE_ENV.trim().length > 0
      ? path.resolve(process.env.HARMORA_VOICE_ENV)
      : path.join(os.homedir(), ".cache", "harmora", "voice-env");
  const py =
    process.platform === "win32"
      ? path.join(envDir, "Scripts", "python.exe")
      : path.join(envDir, "bin", "python");
  return fs.existsSync(py) ? py : null;
}

function tryLibrosaBeatAnalysis(mediaPath: string, fps: number): BeatAnalysisResult | null {
  const py = resolveVoicePythonOrNull();
  if (!py) return null;
  const candidates = [
    path.join(__dirname, "beat-analyzer.py"),
    process.env.HARMORA_SKILL_DIR
      ? path.join(process.env.HARMORA_SKILL_DIR, "scripts", "beat-analyzer.py")
      : "",
  ].filter(Boolean);
  const script = candidates.find((p) => fs.existsSync(p));
  if (!script) return null;

  const res = spawnSync(py, [script, "--input", mediaPath, "--fps", String(fps)], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (res.status !== 0 || !res.stdout) return null;
  try {
    const parsed = JSON.parse(res.stdout) as Partial<BeatAnalysisResult>;
    if (typeof parsed.bpm === "number" || Array.isArray(parsed.beats)) {
      return {
        version: 2,
        bpm: parsed.bpm ?? null,
        bpmConfidence: parsed.bpmConfidence,
        beatIntervalSec: parsed.beatIntervalSec ?? null,
        barSec: parsed.barSec ?? (parsed.beatIntervalSec ? Number((parsed.beatIntervalSec * 4).toFixed(4)) : null),
        musicalKey: parsed.musicalKey ?? null,
        scale: parsed.scale ?? parsed.musicalKey?.scaleNames,
        beats: parsed.beats ?? [],
        downbeats: parsed.downbeats ?? [],
        phrases: parsed.phrases ?? [],
        drops: parsed.drops ?? [],
        onsets: parsed.onsets ?? [],
      };
    }
  } catch {
    return null;
  }
  return null;
}

function analyzeAudioBeats(
  mediaPath: string,
  fps: number,
  durationSec: number
): BeatAnalysisResult {
  // Primary: Studio MIR librosa analyzer (HPSS + parabolic BPM + downbeats + phrases + Krumhansl key)
  const mir = tryLibrosaBeatAnalysis(mediaPath, fps);
  if (mir && mir.bpm !== null && mir.beats.length > 0) {
    return mir;
  }

  // Safe zero-dependency FFmpeg/JS fallback
  const empty: BeatAnalysisResult = {
    version: 2,
    bpm: null,
    beatIntervalSec: null,
    barSec: null,
    musicalKey: null,
    beats: [],
    downbeats: [],
    phrases: [],
    drops: [],
    onsets: [],
  };
  const sampleRate = 22050;
  // Cap beat decode at 10 minutes to keep RAM bounded
  const maxDecodeSec = Math.min(Math.max(durationSec, 1), 600);
  const res = spawnSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      mediaPath,
      "-t",
      String(maxDecodeSec),
      "-vn",
      "-ac",
      "1",
      "-ar",
      String(sampleRate),
      "-f",
      "f32le",
      "pipe:1",
    ],
    { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 }
  );

  if (res.status !== 0 || !res.stdout || res.stdout.byteLength < sampleRate * 2) {
    return empty;
  }

  const rawBuf = res.stdout;
  const sampleCount = Math.floor(rawBuf.byteLength / 4);
  const samples = new Float32Array(
    rawBuf.buffer,
    rawBuf.byteOffset,
    sampleCount
  );

  // 1-pole lowpass (~180Hz) to isolate kick/sub-bass transients alongside full-band energy
  const dt = 1 / sampleRate;
  const rc = 1 / (2 * Math.PI * 180);
  const alpha = dt / (rc + dt);

  const hop = 220; // ~10ms hop
  const win = 440; // ~20ms window
  const hopSec = hop / sampleRate;
  const numFrames = Math.max(0, Math.floor((sampleCount - win) / hop));
  if (numFrames < 40) {
    return empty;
  }

  const lowSamples = new Float32Array(sampleCount);
  let lp = 0;
  for (let i = 0; i < sampleCount; i++) {
    lp += alpha * (samples[i] - lp);
    lowSamples[i] = lp;
  }

  const fullE = new Float32Array(numFrames);
  const lowE = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    let sumFull = 0;
    let sumLow = 0;
    for (let j = 0; j < win; j++) {
      const sf = samples[start + j];
      const sl = lowSamples[start + j];
      sumFull += sf * sf;
      sumLow += sl * sl;
    }
    fullE[f] = Math.log1p(100 * Math.sqrt(sumFull / win));
    lowE[f] = Math.log1p(100 * Math.sqrt(sumLow / win));
  }

  const novelty = new Float32Array(numFrames);
  let maxNov = 0;
  for (let f = 1; f < numFrames; f++) {
    const dFull = Math.max(0, fullE[f] - fullE[f - 1]);
    const dLow = Math.max(0, lowE[f] - lowE[f - 1]);
    const v = dLow * 0.62 + dFull * 0.38;
    novelty[f] = v;
    if (v > maxNov) maxNov = v;
  }

  if (maxNov < 1e-4) {
    return empty;
  }

  // Adaptive peak picking over ±250ms local window
  const halfWin = 25;
  const minPeakGap = 22; // ~220ms
  const rawPeaks: Array<{ frameIdx: number; value: number }> = [];

  for (let f = 2; f < numFrames - 2; f++) {
    const v = novelty[f];
    if (
      v <= novelty[f - 1] ||
      v < novelty[f + 1] ||
      v <= novelty[f - 2] ||
      v < novelty[f + 2]
    ) {
      continue;
    }
    const lo = Math.max(0, f - halfWin);
    const hi = Math.min(numFrames - 1, f + halfWin);
    let mean = 0;
    const count = hi - lo + 1;
    for (let k = lo; k <= hi; k++) mean += novelty[k];
    mean /= count;
    let variance = 0;
    for (let k = lo; k <= hi; k++) {
      const diff = novelty[k] - mean;
      variance += diff * diff;
    }
    const std = Math.sqrt(variance / count);
    const thresh = Math.max(mean + 1.35 * std, maxNov * 0.14);
    if (v >= thresh) {
      const prev = rawPeaks[rawPeaks.length - 1];
      if (prev && f - prev.frameIdx < minPeakGap) {
        if (v > prev.value) {
          prev.frameIdx = f;
          prev.value = v;
        }
      } else {
        rawPeaks.push({ frameIdx: f, value: v });
      }
    }
  }

  const maxPeakVal = rawPeaks.reduce((m, p) => Math.max(m, p.value), 1e-6);
  const onsets: OnsetEvent[] = rawPeaks.map((p) => {
    const timeSec = Number((p.frameIdx * hopSec).toFixed(3));
    return {
      timeSec,
      frame: Math.round(timeSec * fps),
      strength: Number((p.value / maxPeakVal).toFixed(3)),
    };
  });

  // Autocorrelation BPM estimation across 70..180 BPM with gentle preference for 90..155 BPM
  const minBpm = 70;
  const maxBpm = 180;
  const minLag = Math.max(10, Math.round(60 / (maxBpm * hopSec)));
  const maxLag = Math.min(Math.floor(numFrames / 3), Math.round(60 / (minBpm * hopSec)));

  let bestLag = -1;
  let bestScore = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const limit = numFrames - lag;
    for (let i = 0; i < limit; i++) {
      sum += novelty[i] * novelty[i + lag];
    }
    const norm = sum / Math.max(1, limit);
    const candidateBpm = 60 / (lag * hopSec);
    // Mild Gaussian prior centered around 120 BPM to resolve half/double-time ties cleanly
    const prior = Math.exp(-0.5 * Math.pow((candidateBpm - 122) / 38, 2));
    const score = norm * (0.75 + 0.25 * prior);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestScore <= 0) {
    return { ...empty, onsets };
  }

  const beatIntervalSec = Number((bestLag * hopSec).toFixed(4));
  const bpm = Number((60 / beatIntervalSec).toFixed(1));

  // Find optimal phase offset within [0, bestLag) maximizing beat-aligned novelty
  let bestPhase = 0;
  let bestPhaseScore = -1;
  for (let phase = 0; phase < bestLag; phase++) {
    let s = 0;
    for (let pos = phase; pos < numFrames; pos += bestLag) {
      const localMax = Math.max(
        novelty[Math.max(0, pos - 1)],
        novelty[pos],
        novelty[Math.min(numFrames - 1, pos + 1)]
      );
      s += localMax;
    }
    if (s > bestPhaseScore) {
      bestPhaseScore = s;
      bestPhase = phase;
    }
  }

  // Pick strongest 4-beat bar phase for downbeats
  const rawGrid: Array<{ timeSec: number; strength: number }> = [];
  for (let pos = bestPhase; pos < numFrames; pos += bestLag) {
    const gridTime = pos * hopSec;
    if (gridTime > durationSec - 0.05) break;
    // Snap gently to a strong onset within ±45ms if available
    let snappedTime = gridTime;
    let strength = Math.min(1, novelty[pos] / maxPeakVal);
    for (const o of onsets) {
      if (Math.abs(o.timeSec - gridTime) <= 0.045) {
        if (o.strength >= strength) {
          snappedTime = o.timeSec;
          strength = o.strength;
        }
      }
    }
    rawGrid.push({
      timeSec: Number(snappedTime.toFixed(3)),
      strength: Number(strength.toFixed(3)),
    });
  }

  let bestBarOffset = 0;
  let bestBarEnergy = -1;
  for (let offset = 0; offset < 4; offset++) {
    let sum = 0;
    let cnt = 0;
    for (let i = offset; i < rawGrid.length; i += 4) {
      sum += rawGrid[i].strength;
      cnt++;
    }
    const avg = cnt > 0 ? sum / cnt : 0;
    if (avg > bestBarEnergy) {
      bestBarEnergy = avg;
      bestBarOffset = offset;
    }
  }

  const beats: BeatEvent[] = [];
  const downbeats: DownbeatEvent[] = [];
  let barCounter = 0;
  for (let i = 0; i < rawGrid.length; i++) {
    const isDownbeat = i % 4 === bestBarOffset;
    const item = rawGrid[i];
    const frame = Math.round(item.timeSec * fps);
    beats.push({
      index: i + 1,
      timeSec: item.timeSec,
      frame,
      strength: item.strength,
      isDownbeat,
    });
    if (isDownbeat) {
      barCounter++;
      downbeats.push({
        bar: barCounter,
        timeSec: item.timeSec,
        frame,
      });
    }
  }

  return {
    version: 2,
    bpm,
    beatIntervalSec,
    barSec: Number((beatIntervalSec * 4).toFixed(4)),
    musicalKey: null,
    beats,
    downbeats,
    phrases: [],
    drops: [],
    onsets,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (hasFlag(flags, "help") || hasFlag(flags, "h")) {
    printUsage();
    process.exit(0);
  }

  const input =
    positional[0] ?? getStringFlag(flags, "input") ?? getStringFlag(flags, "url");
  if (!input) {
    printUsage();
    throw new Error("Missing reference URL or local media file path.");
  }

  const slug = slugify(getStringFlag(flags, "slug") ?? deriveSlug(input));
  const outFlag = getStringFlag(flags, "out");
  const outDir = outFlag
    ? path.resolve(outFlag)
    : path.resolve(process.cwd(), "harmora-refs", slug);

  const cutThreshRaw = parseFloat(getStringFlag(flags, "cut-threshold") ?? "0.28");
  const cutThreshold =
    Number.isFinite(cutThreshRaw) && cutThreshRaw >= 0.05 && cutThreshRaw <= 0.9
      ? cutThreshRaw
      : 0.28;
  const maxDimRaw = parseInt(getStringFlag(flags, "max-dim") ?? "1280", 10);
  const maxDim = Number.isFinite(maxDimRaw) && maxDimRaw >= 360 ? maxDimRaw : 1280;
  const maxHeightFlag = getStringFlag(flags, "max-height");
  const maxHeight = maxHeightFlag ? parseInt(maxHeightFlag, 10) : undefined;
  const fpsOverrideFlag = getStringFlag(flags, "fps");
  const fpsOverride = fpsOverrideFlag ? parseFloat(fpsOverrideFlag) : undefined;
  const keepOriginal = hasFlag(flags, "keep-original");
  const cookiesFile = getStringFlag(flags, "cookies");
  const cookiesBrowser = getStringFlag(flags, "cookies-from-browser");

  fs.mkdirSync(outDir, { recursive: true });

  let sourcePath: string;
  let downloadedTemp = false;
  if (isHttpUrl(input)) {
    sourcePath = path.join(outDir, "ref-source.mp4");
    fs.rmSync(sourcePath, { force: true });
    downloadWithYtDlp(input, sourcePath, cookiesFile, cookiesBrowser);
    downloadedTemp = true;
  } else {
    sourcePath = path.resolve(input);
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Reference file not found: ${sourcePath}`);
    }
  }

  const probed = probeMedia(sourcePath);
  const targetFps =
    fpsOverride && Number.isFinite(fpsOverride) && fpsOverride > 0
      ? fpsOverride
      : probed.video?.fps ?? 30;

  let watchRefPath: string | null = null;
  if (probed.video) {
    watchRefPath = path.join(outDir, "ref.mp4");
    prepareWatchCopy(
      sourcePath,
      watchRefPath,
      probed.video,
      probed.sizeBytes,
      maxDim,
      maxHeight && Number.isFinite(maxHeight) ? maxHeight : undefined
    );
    if (downloadedTemp && !keepOriginal && path.resolve(sourcePath) !== path.resolve(watchRefPath)) {
      fs.rmSync(sourcePath, { force: true });
      sourcePath = watchRefPath;
    }
  } else {
    const ext = path.extname(sourcePath) || ".mp3";
    const localAudioCopy = path.join(outDir, `ref-audio${ext}`);
    if (path.resolve(sourcePath) !== path.resolve(localAudioCopy)) {
      fs.copyFileSync(sourcePath, localAudioCopy);
    }
    watchRefPath = localAudioCopy;
  }

  // Detect shot cuts on video stream
  const cutResult = probed.video
    ? detectShotCuts(watchRefPath!, targetFps, probed.durationSec, cutThreshold)
    : { cuts: [], shots: [] };

  // Detect audio volume, silences, and beats
  const volResult = probed.audio
    ? detectAudioVolumeAndSilences(watchRefPath!, targetFps, probed.durationSec)
    : { meanVolumeDb: null, maxVolumeDb: null, silences: [] };

  if (probed.audio) {
    probed.audio.meanVolumeDb = volResult.meanVolumeDb;
    probed.audio.maxVolumeDb = volResult.maxVolumeDb;
  }

  const beatResult: BeatAnalysisResult = probed.audio
    ? analyzeAudioBeats(watchRefPath!, targetFps, probed.durationSec)
    : {
        version: 2,
        bpm: null,
        beatIntervalSec: null,
        barSec: null,
        musicalKey: null,
        beats: [],
        downbeats: [],
        phrases: [],
        drops: [],
        onsets: [],
      };

  const shotDurations = cutResult.shots.map((s) => s.durationSec);
  const avgShotSec =
    shotDurations.length > 0
      ? Number(
          (shotDurations.reduce((a, b) => a + b, 0) / shotDurations.length).toFixed(2)
        )
      : null;
  const medianShotSec =
    shotDurations.length > 0 ? Number(median(shotDurations).toFixed(2)) : null;
  const fastestShotSec =
    shotDurations.length > 0 ? Number(Math.min(...shotDurations).toFixed(2)) : null;

  const watchSizeMb =
    watchRefPath && fs.existsSync(watchRefPath)
      ? Number((fs.statSync(watchRefPath).size / (1024 * 1024)).toFixed(2))
      : null;

  const telemetry = {
    slug,
    sourceInput: input,
    ingestedAt: new Date().toISOString(),
    watchPath: watchRefPath,
    watchSizeMb,
    durationSec: probed.durationSec,
    analysisFps: targetFps,
    cutThreshold,
    video: probed.video,
    audio: probed.audio,
    pacing: {
      shotCount: cutResult.shots.length,
      cutCount: cutResult.cuts.length,
      avgShotSec,
      medianShotSec,
      fastestShotSec,
      bpm: beatResult.bpm,
      beatIntervalSec: beatResult.beatIntervalSec,
      barSec: beatResult.barSec ?? null,
      musicalKey: beatResult.musicalKey?.label ?? null,
      onsetCount: beatResult.onsets.length,
      silenceCount: volResult.silences.length,
    },
    musicalKey: beatResult.musicalKey ?? null,
    cuts: cutResult.cuts,
    shots: cutResult.shots,
    silences: volResult.silences,
    beats: beatResult.beats,
    downbeats: beatResult.downbeats,
    phrases: beatResult.phrases,
    drops: beatResult.drops,
  };

  const beatMap = {
    version: 2,
    slug,
    source: watchRefPath ? path.basename(watchRefPath) : path.basename(sourcePath),
    fps: targetFps,
    durationSec: probed.durationSec,
    bpm: beatResult.bpm,
    bpmConfidence: beatResult.bpmConfidence ?? null,
    beatIntervalSec: beatResult.beatIntervalSec,
    barSec: beatResult.barSec ?? null,
    musicalKey: beatResult.musicalKey ?? null,
    scale: beatResult.scale ?? beatResult.musicalKey?.scaleNames ?? null,
    beats: beatResult.beats,
    downbeats: beatResult.downbeats,
    phrases: beatResult.phrases,
    drops: beatResult.drops,
    onsets: beatResult.onsets,
    cuts: cutResult.cuts.map((c) => ({ timeSec: c.timeSec, frame: c.frame })),
    silences: volResult.silences,
  };

  const telemetryPath = path.join(outDir, "ref-telemetry.json");
  const beatMapPath = path.join(outDir, "beatMap.json");
  const summaryPath = path.join(outDir, "ref-summary.txt");

  fs.writeFileSync(telemetryPath, JSON.stringify(telemetry, null, 2));
  fs.writeFileSync(beatMapPath, JSON.stringify(beatMap, null, 2));

  const lines: string[] = [
    `Harmora Reference Summary — ${slug}`,
    `Watch file: ${watchRefPath} (${watchSizeMb ?? "?"} MB)`,
    `Duration:   ${probed.durationSec.toFixed(2)}s @ ${targetFps}fps`,
  ];

  if (probed.video) {
    lines.push(
      `Video:      ${probed.video.width}x${probed.video.height} (${probed.video.aspectRatio}, ${probed.video.orientation}) · ${probed.video.codec} · ${probed.video.totalFrames} frames`
    );
  } else {
    lines.push(`Video:      none (audio-only input)`);
  }

  if (probed.audio) {
    lines.push(
      `Audio:      ${probed.audio.codec} ${probed.audio.sampleRate}Hz ${probed.audio.channels}ch · mean ${probed.audio.meanVolumeDb ?? "?"} dB · peak ${probed.audio.maxVolumeDb ?? "?"} dB`
    );
  } else {
    lines.push(`Audio:      none`);
  }

  lines.push(
    `Rhythm:     BPM ~${beatResult.bpm ?? "n/a"}${beatResult.musicalKey?.label ? ` · Key ${beatResult.musicalKey.label}` : ""} · ${beatResult.beats.length} beats · ${beatResult.downbeats.length} downbeats · ${beatResult.phrases.length} phrases · ${cutResult.cuts.length} detected cuts (avg shot ${avgShotSec ?? "n/a"}s, median ${medianShotSec ?? "n/a"}s, fastest ${fastestShotSec ?? "n/a"}s)`
  );

  if (cutResult.shots.length > 0) {
    lines.push("");
    lines.push(`Shots (cut threshold ${cutThreshold}):`);
    const previewShots = cutResult.shots.slice(0, 24);
    for (const s of previewShots) {
      lines.push(
        `  #${String(s.index).padStart(2, "0")}  ${s.startSec.toFixed(2)}s -> ${s.endSec.toFixed(2)}s (${s.durationSec.toFixed(2)}s | f${s.startFrame}..f${s.endFrame})`
      );
    }
    if (cutResult.shots.length > previewShots.length) {
      lines.push(`  ... +${cutResult.shots.length - previewShots.length} more shots in ref-telemetry.json`);
    }
  }

  if (volResult.silences.length > 0) {
    lines.push("");
    lines.push("Silence gaps (>= 140ms):");
    for (const w of volResult.silences.slice(0, 12)) {
      lines.push(
        `  ${w.startSec.toFixed(2)}s -> ${w.endSec.toFixed(2)}s (${Math.round(w.durationSec * 1000)}ms | f${w.startFrame}..f${w.endFrame})`
      );
    }
  }

  lines.push("");
  lines.push(`Files: ${summaryPath} | ${beatMapPath} | ${telemetryPath}`);
  lines.push(`Next:  Open ${watchRefPath} natively with read_file to inspect motion curves, typography, transitions, and audio.`);

  const summaryText = lines.join("\n") + "\n";
  fs.writeFileSync(summaryPath, summaryText);
  console.log("\n" + summaryText);
}

main().catch((err) => {
  console.error("[harmora:ref] Error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});

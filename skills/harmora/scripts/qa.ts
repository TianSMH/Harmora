import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
import type { TimingData } from "../src/core/types";
import {
  applyRenderOverrides,
  getOrBuildBundle,
  getStringFlag,
  hasFlag,
  parseArgs,
  probeDurationMs,
  resolveProjectDir,
  resolveRuntimeDir,
  syncActiveProject,
} from "./shared";

// ============================================================================
// Types
// ============================================================================

interface QaFrameEntry {
  label: string;
  kind: "still" | "filmstrip";
  sceneId: string;
  frame: number;
  timeSec: number;
  path: string;
}

interface QaSheetEntry {
  label: string;
  path: string;
  covers: string[];
}

interface FiveBandSpectrum {
  centroidHz: number;
  rolloff85Hz: number;
  sub20_120Pct: number;
  warmth120_600Pct: number;
  body600_2500Pct: number;
  presenceHarsh2500_6500Pct: number;
  airGt6500Pct: number;
  harshGt4000Pct: number;
}

interface AudioSoundstageAudit {
  file: string;
  durationSec: number;
  video: {
    width: number | null;
    height: number | null;
    fps: number | null;
    codec: string | null;
  } | null;
  audio: {
    codec: string | null;
    sampleRate: number | null;
    channels: number | null;
  };
  loudness: {
    integratedLufs: number | null;
    lraLu: number | null;
    truePeakDbtp: number | null;
    rmsDb: number;
    peakDb: number;
    clippedSamples: number;
  };
  stereo: {
    correlation: number;
    sideMidRatio: number;
    monoCollapsed: boolean;
    phaseInverted: boolean;
  };
  spectrum: FiveBandSpectrum;
  dynamics: {
    quietWindowPct: number;
    silenceVacuumCount: number;
  };
}

interface VaultFileAudit {
  name: string;
  category: string;
  sampleRate: number;
  channels: number;
  durationMs: number;
  peakDb: number;
  catalogPeakDb: number | null;
  peakErrDb: number | null;
  rmsDb: number;
  end2msDb: number;
  trailingSilencePct: number;
  leadingSilenceMs: number;
  stereoCorrelation: number;
  sideMidRatio: number;
  fakeStereo: boolean;
  measuredApexMs: number;
  catalogApexMs: number | null;
  vaultApexMs: number | null;
  apexDriftMs: number | null;
  spectrum: FiveBandSpectrum;
  violations: string[];
}

interface VaultIntegrityAudit {
  vaultDir: string;
  vaultApexPath: string | null;
  totalFiles: number;
  trueStereoCount: number;
  fakeStereoCount: number;
  fakeStereoRatio: number;
  negativeCorrCount: number;
  catalogPeakMismatchCount: number;
  maxCatalogPeakErrDb: number;
  hardEndClickCount: number;
  severeEndClickCount: number;
  apexDriftFailCount: number;
  maxApexDriftMs: number;
  harshUiCount: number;
  passed: boolean;
  score: number;
  redLines: string[];
  issues: string[];
  warnings: string[];
  files: VaultFileAudit[];
}

interface PatrickScoreBreakdown {
  loudnessMastering: { score: number; max: number };
  stereoSoundstage: { score: number; max: number };
  spectralWarmth: { score: number; max: number };
  dynamicsAndCadence: { score: number; max: number };
  vaultIntegrity?: { score: number; max: number };
}

interface PatrickQualityGateResult {
  passed: boolean;
  minPassingScore: number;
  patrickScore: number;
  redLines: string[];
  breakdown: PatrickScoreBreakdown;
}

const PATRICK_MIN_SCORE = 85;
const AUDIO_EXTENSIONS = new Set([".wav", ".mp3", ".m4a", ".ogg", ".flac"]);

// ============================================================================
// Pure TypeScript DSP: Iterative Radix-2 FFT + 5-Band Spectrum + Stereo Stats
// ============================================================================

function fftRadix2(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

function computeFiveBandSpectrum(mono: Float32Array, sampleRate: number, hopSize: number): FiveBandSpectrum {
  const N = 2048;
  const half = N >> 1;
  const hann = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    hann[k] = 0.5 * (1 - Math.cos((2 * Math.PI * k) / (N - 1)));
  }

  const pwr = new Float64Array(half + 1);
  const re = new Float64Array(N);
  const im = new Float64Array(N);

  const totalLen = Math.max(N, mono.length);
  const hop = Math.max(256, hopSize);

  for (let start = 0; start <= totalLen - N; start += hop) {
    for (let k = 0; k < N; k++) {
      const idx = start + k;
      const sample = idx < mono.length ? mono[idx] : 0;
      re[k] = sample * hann[k];
      im[k] = 0;
    }
    fftRadix2(re, im);
    for (let k = 1; k <= half; k++) {
      pwr[k] += re[k] * re[k] + im[k] * im[k];
    }
  }

  let totalPwr = 0;
  for (let k = 1; k <= half; k++) totalPwr += pwr[k];

  if (totalPwr <= 1e-18) {
    return {
      centroidHz: 0,
      rolloff85Hz: 0,
      sub20_120Pct: 0,
      warmth120_600Pct: 0,
      body600_2500Pct: 0,
      presenceHarsh2500_6500Pct: 0,
      airGt6500Pct: 0,
      harshGt4000Pct: 0,
    };
  }

  const binHz = sampleRate / N;
  let weightedFreq = 0;
  let cum = 0;
  let rolloff85Hz = (sampleRate / 2);
  let rolloffFound = false;

  let subE = 0;
  let warmthE = 0;
  let bodyE = 0;
  let presenceE = 0;
  let airE = 0;
  let harsh4kE = 0;

  for (let k = 1; k <= half; k++) {
    const f = k * binHz;
    const e = pwr[k];
    weightedFreq += f * e;
    cum += e;
    if (!rolloffFound && cum >= 0.85 * totalPwr) {
      rolloff85Hz = f;
      rolloffFound = true;
    }
    if (f >= 20 && f < 120) subE += e;
    else if (f >= 120 && f < 600) warmthE += e;
    else if (f >= 600 && f < 2500) bodyE += e;
    else if (f >= 2500 && f < 6500) presenceE += e;
    else if (f >= 6500) airE += e;

    if (f >= 4000) harsh4kE += e;
  }

  const pct = (val: number) => Number(((val / totalPwr) * 100).toFixed(1));
  return {
    centroidHz: Math.round(weightedFreq / totalPwr),
    rolloff85Hz: Math.round(rolloff85Hz),
    sub20_120Pct: pct(subE),
    warmth120_600Pct: pct(warmthE),
    body600_2500Pct: pct(bodyE),
    presenceHarsh2500_6500Pct: pct(presenceE),
    airGt6500Pct: pct(airE),
    harshGt4000Pct: pct(harsh4kE),
  };
}

function decodePcmStereo(filePath: string, targetSampleRate = 48000): {
  left: Float32Array;
  right: Float32Array;
  mono: Float32Array;
  sampleRate: number;
} {
  const res = spawnSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      filePath,
      "-vn",
      "-ac",
      "2",
      "-ar",
      String(targetSampleRate),
      "-f",
      "s16le",
      "-",
    ],
    { maxBuffer: 256 * 1024 * 1024 }
  );

  if (res.status !== 0 || !res.stdout) {
    throw new Error(
      `ffmpeg PCM decode failed for ${filePath}: ${res.stderr ? res.stderr.toString("utf8") : "unknown error"}`
    );
  }

  const buf = res.stdout as Buffer;
  const frameCount = Math.floor(buf.length / 4);
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);
  const mono = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    const l = buf.readInt16LE(i * 4) / 32768;
    const r = buf.readInt16LE(i * 4 + 2) / 32768;
    left[i] = l;
    right[i] = r;
    mono[i] = (l + r) * 0.5;
  }

  return { left, right, mono, sampleRate: targetSampleRate };
}

function parseWavFileRaw(filePath: string): {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  left: Float32Array;
  right: Float32Array;
  mono: Float32Array;
} {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    // Fallback to ffmpeg decode for non-standard WAV containers
    const decoded = decodePcmStereo(filePath, 48000);
    return {
      channels: 2,
      bitsPerSample: 16,
      ...decoded,
    };
  }

  let offset = 12;
  let audioFormat = 1;
  let channels = 1;
  let sampleRate = 48000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const chunkDataStart = offset + 8;
    if (chunkId === "fmt ") {
      audioFormat = buf.readUInt16LE(chunkDataStart);
      channels = buf.readUInt16LE(chunkDataStart + 2);
      sampleRate = buf.readUInt32LE(chunkDataStart + 4);
      bitsPerSample = buf.readUInt16LE(chunkDataStart + 14);
    } else if (chunkId === "data") {
      dataOffset = chunkDataStart;
      dataSize = Math.min(chunkSize, buf.length - chunkDataStart);
      break;
    }
    offset = chunkDataStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || (audioFormat !== 1 && audioFormat !== 3)) {
    const decoded = decodePcmStereo(filePath, 48000);
    return {
      channels: 2,
      bitsPerSample: 16,
      ...decoded,
    };
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameStride = bytesPerSample * channels;
  const frameCount = Math.floor(dataSize / frameStride);
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);
  const mono = new Float32Array(frameCount);

  const readSample = (pos: number): number => {
    if (audioFormat === 3 && bitsPerSample === 32) {
      return buf.readFloatLE(pos);
    }
    if (bitsPerSample === 16) {
      return buf.readInt16LE(pos) / 32768;
    }
    if (bitsPerSample === 24) {
      const b0 = buf[pos];
      const b1 = buf[pos + 1];
      const b2 = buf[pos + 2];
      let v = b0 | (b1 << 8) | (b2 << 16);
      if (v & 0x800000) v |= 0xff000000;
      return v / 8388608;
    }
    if (bitsPerSample === 32) {
      return buf.readInt32LE(pos) / 2147483648;
    }
    return (buf[pos] - 128) / 128;
  };

  for (let i = 0; i < frameCount; i++) {
    const base = dataOffset + i * frameStride;
    const l = readSample(base);
    const r = channels >= 2 ? readSample(base + bytesPerSample) : l;
    left[i] = l;
    right[i] = r;
    mono[i] = (l + r) * 0.5;
  }

  return { sampleRate, channels, bitsPerSample, left, right, mono };
}

function computeStereoMetrics(left: Float32Array, right: Float32Array): {
  correlation: number;
  sideMidRatio: number;
  identicalLR: boolean;
} {
  let ll = 0;
  let rr = 0;
  let lr = 0;
  let diffSq = 0;
  let sumSq = 0;
  let identicalLR = true;

  for (let i = 0; i < left.length; i++) {
    const l = left[i];
    const r = right[i];
    if (identicalLR && Math.abs(l - r) > 1e-6) {
      identicalLR = false;
    }
    ll += l * l;
    rr += r * r;
    lr += l * r;
    const d = l - r;
    const s = l + r;
    diffSq += d * d;
    sumSq += s * s;
  }

  const denom = Math.sqrt(ll * rr);
  const correlation = denom > 1e-12 ? lr / denom : 1.0;
  const sideMidRatio = sumSq > 1e-12 ? Math.sqrt(diffSq / sumSq) : 0.0;

  return {
    correlation: Number(correlation.toFixed(3)),
    sideMidRatio: Number(sideMidRatio.toFixed(3)),
    identicalLR,
  };
}

function toDb(amp: number): number {
  if (amp <= 1e-12) return -120;
  return Number((20 * Math.log10(amp)).toFixed(2));
}

// ============================================================================
// Audio & Soundstage Audit (Full Render / Stem)
// ============================================================================

function parseRegexFloat(text: string, regex: RegExp): number | null {
  const m = text.match(regex);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return Number.isFinite(v) ? v : null;
}

function probeAudioSoundstage(filePath: string): AudioSoundstageAudit {
  const ffprobeRes = spawnSync(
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

  let durationSec = 0;
  let videoMeta: AudioSoundstageAudit["video"] = null;
  let audioMeta: AudioSoundstageAudit["audio"] = {
    codec: null,
    sampleRate: null,
    channels: null,
  };

  if (ffprobeRes.status === 0 && ffprobeRes.stdout) {
    const info = JSON.parse(ffprobeRes.stdout) as {
      format?: { duration?: string };
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
        r_frame_rate?: string;
        sample_rate?: string;
        channels?: number;
      }>;
    };
    durationSec = Number((parseFloat(info.format?.duration ?? "0") || 0).toFixed(2));
    const vStream = info.streams?.find((s) => s.codec_type === "video");
    if (vStream) {
      let fps: number | null = null;
      if (vStream.r_frame_rate && vStream.r_frame_rate.includes("/")) {
        const [num, den] = vStream.r_frame_rate.split("/").map(Number);
        if (den > 0) fps = Number((num / den).toFixed(3));
      }
      videoMeta = {
        width: vStream.width ?? null,
        height: vStream.height ?? null,
        fps,
        codec: vStream.codec_name ?? null,
      };
    }
    const aStream = info.streams?.find((s) => s.codec_type === "audio");
    if (aStream) {
      audioMeta = {
        codec: aStream.codec_name ?? null,
        sampleRate: aStream.sample_rate ? parseInt(aStream.sample_rate, 10) : null,
        channels: aStream.channels ?? null,
      };
    }
  }

  // EBU R128 Loudness + True Peak
  const ebuRes = spawnSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-nostats",
      "-i",
      filePath,
      "-vn",
      "-filter_complex",
      "[0:a]ebur128=peak=true:framelog=quiet[out]",
      "-map",
      "[out]",
      "-f",
      "null",
      "-",
    ],
    { encoding: "utf8" }
  );
  const ebuErr = ebuRes.stderr ?? "";
  const integratedLufs = parseRegexFloat(
    ebuErr,
    /Integrated loudness:\s*\r?\n\s*I:\s*([-\d.]+)\s*LUFS/
  );
  const lraLu = parseRegexFloat(
    ebuErr,
    /Loudness range:\s*\r?\n\s*LRA:\s*([-\d.]+)\s*LU/
  );
  const truePeakDbtp = parseRegexFloat(
    ebuErr,
    /True peak:\s*\r?\n\s*Peak:\s*([-\d.]+)\s*dBFS/
  );

  // Decode 48kHz stereo PCM for deterministic Stereo + 5-Band Spectrum + Dynamics
  const { left, right, mono, sampleRate } = decodePcmStereo(filePath, 48000);
  if (durationSec <= 0 && mono.length > 0) {
    durationSec = Number((mono.length / sampleRate).toFixed(2));
  }

  let peakAbs = 0;
  let clippedSamples = 0;
  let sumSq = 0;
  for (let i = 0; i < mono.length; i++) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(right[i]);
    if (al > peakAbs) peakAbs = al;
    if (ar > peakAbs) peakAbs = ar;
    if (al >= 0.999) clippedSamples++;
    if (ar >= 0.999) clippedSamples++;
    sumSq += mono[i] * mono[i];
  }
  const rms = mono.length > 0 ? Math.sqrt(sumSq / mono.length) : 0;

  const stereo = computeStereoMetrics(left, right);
  // Hop 8192 (~170ms) on full renders keeps analysis under ~40ms while remaining accurate
  const spectrum = computeFiveBandSpectrum(mono, sampleRate, 8192);

  // Silence vacuums & quiet breathing room (< -35 dBFS in 50ms windows; >= 140ms contiguous = 3+ windows)
  const winSamples = Math.max(1, Math.floor(sampleRate * 0.05));
  const totalWins = Math.floor(mono.length / winSamples);
  let quietWins = 0;
  let contiguousQuiet = 0;
  let silenceVacuumCount = 0;
  const quietAmpThresh = Math.pow(10, -35 / 20);

  for (let w = 0; w < totalWins; w++) {
    let wSq = 0;
    const start = w * winSamples;
    for (let j = 0; j < winSamples; j++) {
      const s = mono[start + j];
      wSq += s * s;
    }
    const wRms = Math.sqrt(wSq / winSamples);
    if (wRms < quietAmpThresh) {
      quietWins++;
      contiguousQuiet++;
    } else {
      if (contiguousQuiet >= 3) silenceVacuumCount++;
      contiguousQuiet = 0;
    }
  }
  if (contiguousQuiet >= 3) silenceVacuumCount++;

  return {
    file: filePath,
    durationSec,
    video: videoMeta,
    audio: audioMeta,
    loudness: {
      integratedLufs,
      lraLu,
      truePeakDbtp,
      rmsDb: toDb(rms),
      peakDb: toDb(peakAbs),
      clippedSamples,
    },
    stereo: {
      correlation: stereo.correlation,
      sideMidRatio: stereo.sideMidRatio,
      monoCollapsed: stereo.correlation > 0.92 || stereo.sideMidRatio < 0.12,
      phaseInverted: stereo.correlation < 0,
    },
    spectrum,
    dynamics: {
      quietWindowPct: totalWins > 0 ? Number(((quietWins / totalWins) * 100).toFixed(1)) : 0,
      silenceVacuumCount,
    },
  };
}

// ============================================================================
// SFX Vault Integrity Audit (--audit-vault / automatic vault verification)
// ============================================================================

function resolveVaultDir(explicit?: string, runtimeDir?: string): string | null {
  const candidates: string[] = [];
  if (explicit) candidates.push(path.resolve(explicit));
  if (process.env.HARMORA_SKILL_DIR) {
    candidates.push(path.join(process.env.HARMORA_SKILL_DIR, "assets", "sfx-vault"));
  }
  candidates.push(path.resolve(SCRIPT_DIR, "..", "assets", "sfx-vault"));
  if (runtimeDir) {
    candidates.push(path.join(runtimeDir, "public", "assets", "sfx-vault"));
  }
  candidates.push(path.resolve(process.cwd(), "skills", "harmora", "assets", "sfx-vault"));

  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.existsSync(path.join(dir, "CATALOG.json"))) {
      return dir;
    }
  }
  return null;
}

function loadVaultApexMap(runtimeDir?: string): { path: string | null; map: Record<string, number> } {
  const candidates: string[] = [];
  if (process.env.HARMORA_SKILL_DIR) {
    candidates.push(
      path.join(process.env.HARMORA_SKILL_DIR, "runtime-template", "src", "core", "vaultApex.ts")
    );
  }
  candidates.push(
    path.resolve(SCRIPT_DIR, "..", "runtime-template", "src", "core", "vaultApex.ts")
  );
  if (runtimeDir) {
    candidates.push(path.join(runtimeDir, "src", "core", "vaultApex.ts"));
  }
  candidates.push(
    path.resolve(process.cwd(), "skills", "harmora", "runtime-template", "src", "core", "vaultApex.ts")
  );

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const text = fs.readFileSync(p, "utf8");
      const blockMatch = text.match(/export\s+const\s+VAULT_APEX_MS[\s\S]*?=\s*\{([\s\S]*?)\};/);
      const slice = blockMatch ? blockMatch[1] : text;
      const map: Record<string, number> = {};
      const rx = /"([^"]+)"\s*:\s*([\d.]+)/g;
      let match: RegExpExecArray | null;
      while ((match = rx.exec(slice)) !== null) {
        map[match[1]] = parseFloat(match[2]);
      }
      return { path: p, map };
    }
  }
  return { path: null, map: {} };
}

function auditSfxVault(vaultDir: string, runtimeDir?: string): VaultIntegrityAudit {
  const catalogPath = path.join(vaultDir, "CATALOG.json");
  const catalogRaw = JSON.parse(fs.readFileSync(catalogPath, "utf8")) as {
    sounds?: Array<{
      name: string;
      category?: string;
      peakDb?: number;
      apexMs?: number;
      cue?: string;
    }>;
  };
  const catalogMap = new Map(
    (catalogRaw.sounds ?? []).map((entry) => [entry.name, entry])
  );
  const { path: vaultApexPath, map: vaultApexMap } = loadVaultApexMap(runtimeDir);

  const wavFiles = fs
    .readdirSync(vaultDir)
    .filter((f) => /\.wav$/i.test(f))
    .sort();

  const fileAudits: VaultFileAudit[] = [];
  let fakeStereoCount = 0;
  let negativeCorrCount = 0;
  let catalogPeakMismatchCount = 0;
  let maxCatalogPeakErrDb = 0;
  let hardEndClickCount = 0;
  let severeEndClickCount = 0;
  let apexDriftFailCount = 0;
  let maxApexDriftMs = 0;
  let harshUiCount = 0;

  const issues: string[] = [];
  const warnings: string[] = [];

  for (const filename of wavFiles) {
    const name = filename.replace(/\.wav$/i, "");
    const fullPath = path.join(vaultDir, filename);
    const cat = catalogMap.get(name);
    const category = cat?.category ?? "unknown";
    const wav = parseWavFileRaw(fullPath);

    const durMs = wav.sampleRate > 0 ? (wav.mono.length / wav.sampleRate) * 1000 : 0;

    let peakAbs = 0;
    let sumSq = 0;
    for (let i = 0; i < wav.mono.length; i++) {
      const al = Math.abs(wav.left[i]);
      const ar = Math.abs(wav.right[i]);
      if (al > peakAbs) peakAbs = al;
      if (ar > peakAbs) peakAbs = ar;
      sumSq += wav.mono[i] * wav.mono[i];
    }
    const peakDb = toDb(peakAbs);
    const rmsDb = toDb(wav.mono.length > 0 ? Math.sqrt(sumSq / wav.mono.length) : 0);

    // Final 2ms end-click amplitude check
    const end2msCount = Math.max(1, Math.floor(wav.sampleRate * 0.002));
    let end2msPeak = 0;
    const endStart = Math.max(0, wav.mono.length - end2msCount);
    for (let i = endStart; i < wav.mono.length; i++) {
      const a = Math.max(Math.abs(wav.left[i]), Math.abs(wav.right[i]));
      if (a > end2msPeak) end2msPeak = a;
    }
    const end2msDb = toDb(end2msPeak);

    // Leading / trailing dead silence (< -50 dBFS)
    const silThresh = Math.pow(10, -50 / 20);
    let firstActive = wav.mono.length;
    for (let i = 0; i < wav.mono.length; i++) {
      if (Math.abs(wav.mono[i]) >= silThresh) {
        firstActive = i;
        break;
      }
    }
    let lastActive = 0;
    for (let i = wav.mono.length - 1; i >= 0; i--) {
      if (Math.abs(wav.mono[i]) >= silThresh) {
        lastActive = i;
        break;
      }
    }
    const leadingSilenceMs = Number(((firstActive / wav.sampleRate) * 1000).toFixed(1));
    const trailingSilenceMs =
      lastActive < wav.mono.length
        ? ((wav.mono.length - 1 - lastActive) / wav.sampleRate) * 1000
        : durMs;
    const trailingSilencePct = durMs > 0 ? Number(((trailingSilenceMs / durMs) * 100).toFixed(1)) : 0;

    // Measured apexMs via 3ms sliding RMS window
    const win3ms = Math.max(1, Math.floor(wav.sampleRate * 0.003));
    const step = Math.max(1, Math.floor(win3ms / 2));
    let bestE = -1;
    let bestIdx = 0;
    for (let i = 0; i <= Math.max(0, wav.mono.length - win3ms); i += step) {
      let e = 0;
      for (let j = 0; j < win3ms; j++) {
        const s = wav.mono[i + j];
        e += s * s;
      }
      if (e > bestE) {
        bestE = e;
        bestIdx = i;
      }
    }
    const measuredApexMs = Number(((bestIdx / wav.sampleRate) * 1000).toFixed(1));

    const stereo = computeStereoMetrics(wav.left, wav.right);
    const fakeStereo = wav.channels < 2 || stereo.identicalLR || stereo.sideMidRatio < 0.001;
    const spectrum = computeFiveBandSpectrum(wav.mono, wav.sampleRate, 512);

    const catalogPeakDb = typeof cat?.peakDb === "number" ? cat.peakDb : null;
    const peakErrDb =
      catalogPeakDb !== null ? Number(Math.abs(peakDb - catalogPeakDb).toFixed(2)) : null;

    const catalogApexMs = typeof cat?.apexMs === "number" ? cat.apexMs : null;
    const cueKey = cat?.cue ?? `vault/${name}`;
    const vaultApexMs = typeof vaultApexMap[cueKey] === "number" ? vaultApexMap[cueKey] : null;
    const catDrift = catalogApexMs !== null ? Math.abs(measuredApexMs - catalogApexMs) : null;
    const tsDrift = vaultApexMs !== null ? Math.abs(measuredApexMs - vaultApexMs) : null;
    const maxDrift =
      catDrift !== null && tsDrift !== null
        ? Math.max(catDrift, tsDrift)
        : (tsDrift ?? catDrift);
    const apexDriftMs = maxDrift !== null ? Number(maxDrift.toFixed(1)) : null;

    const violations: string[] = [];

    if (!cat) {
      violations.push("MISSING_CATALOG_ENTRY");
    }
    if (vaultApexPath && vaultApexMs === null) {
      violations.push("MISSING_VAULT_APEX_ENTRY");
    }

    if (fakeStereo) {
      fakeStereoCount++;
      violations.push("FAKE_STEREO");
    }
    if (stereo.correlation < 0) {
      negativeCorrCount++;
      violations.push(`NEG_STEREO_CORR(${stereo.correlation})`);
    }
    if (peakErrDb !== null && peakErrDb > 1.5) {
      catalogPeakMismatchCount++;
      violations.push(`CATALOG_PEAK_DRIFT(${peakErrDb}dB)`);
    }
    if (peakErrDb !== null && peakErrDb > maxCatalogPeakErrDb) {
      maxCatalogPeakErrDb = peakErrDb;
    }
    if (end2msDb > -45) {
      hardEndClickCount++;
      violations.push(`END_CLICK(${end2msDb}dB)`);
      if (end2msDb > -30) severeEndClickCount++;
    }
    if (apexDriftMs !== null && apexDriftMs >= 15) {
      apexDriftFailCount++;
      violations.push(`APEX_DRIFT(${apexDriftMs}ms)`);
    }
    if (apexDriftMs !== null && apexDriftMs > maxApexDriftMs) {
      maxApexDriftMs = apexDriftMs;
    }
    if (
      (category === "ui" || category === "tactile" || category === "organic") &&
      (spectrum.harshGt4000Pct >= 25 || spectrum.centroidHz > 3000)
    ) {
      harshUiCount++;
      violations.push(`HARSH_TACTILE(${spectrum.centroidHz}Hz,>4k=${spectrum.harshGt4000Pct}%)`);
    }
    if (trailingSilencePct > 20) {
      warnings.push(`${name}.wav has ${trailingSilencePct}% dead trailing silence.`);
    }

    fileAudits.push({
      name,
      category,
      sampleRate: wav.sampleRate,
      channels: wav.channels,
      durationMs: Number(durMs.toFixed(1)),
      peakDb,
      catalogPeakDb,
      peakErrDb,
      rmsDb,
      end2msDb,
      trailingSilencePct,
      leadingSilenceMs,
      stereoCorrelation: stereo.correlation,
      sideMidRatio: stereo.sideMidRatio,
      fakeStereo,
      measuredApexMs,
      catalogApexMs,
      vaultApexMs,
      apexDriftMs,
      spectrum,
      violations,
    });
  }

  const totalFiles = fileAudits.length;
  const trueStereoCount = totalFiles - fakeStereoCount;
  const fakeStereoRatio = totalFiles > 0 ? Number((fakeStereoCount / totalFiles).toFixed(3)) : 1;

  // Vault Scoring (0-100) + Hard Red Lines
  const redLines: string[] = [];
  let score = 0;

  // 1. True stereo coverage (25 pts; >20% fake stereo is a strict RED LINE)
  if (fakeStereoRatio <= 0.2) {
    score += 25;
  } else {
    score += Math.max(0, Math.round((1 - fakeStereoRatio) * 18));
    redLines.push(
      `VAULT_FAKE_STEREO: ${fakeStereoCount}/${totalFiles} (${(fakeStereoRatio * 100).toFixed(1)}%) vault WAVs are fake stereo (L===R) > 20% red line.`
    );
  }

  // 2. Zero negative stereo correlation (15 pts)
  if (negativeCorrCount === 0) {
    score += 15;
  } else {
    redLines.push(
      `VAULT_PHASE_INVERTED: ${negativeCorrCount} vault WAV(s) have negative stereo correlation (< 0).`
    );
  }

  // 3. CATALOG.json peak accuracy (18 pts)
  if (catalogPeakMismatchCount === 0 && maxCatalogPeakErrDb <= 1.0) {
    score += 18;
  } else if (catalogPeakMismatchCount === 0) {
    score += 13;
  } else {
    score += Math.max(0, 12 - catalogPeakMismatchCount * 2);
    redLines.push(
      `VAULT_CATALOG_PEAK_DRIFT: ${catalogPeakMismatchCount} vault WAV(s) deviate > 1.5 dB from CATALOG.json peakDb (max ${maxCatalogPeakErrDb.toFixed(1)} dB).`
    );
  }

  // 4. Zero hard end-clicks > -45 dB in final 2ms (18 pts)
  if (hardEndClickCount === 0) {
    score += 18;
  } else {
    score += Math.max(0, 10 - hardEndClickCount * 2);
    redLines.push(
      `VAULT_END_CLICK: ${hardEndClickCount} vault WAV(s) exceed -45 dB in final 2ms (${severeEndClickCount} severe > -30 dB).`
    );
  }

  // 5. VAULT_APEX_MS drift < 15ms (14 pts)
  if (apexDriftFailCount === 0) {
    score += 14;
  } else {
    score += Math.max(0, 8 - apexDriftFailCount * 2);
    redLines.push(
      `VAULT_APEX_DRIFT: ${apexDriftFailCount} vault WAV(s) drift >= 15ms from VAULT_APEX_MS/CATALOG (max ${maxApexDriftMs.toFixed(1)}ms).`
    );
  }

  // 6. Tactile/UI spectral warmth (10 pts)
  if (harshUiCount === 0) {
    score += 10;
  } else {
    score += Math.max(0, 6 - harshUiCount * 3);
    redLines.push(
      `VAULT_HARSH_UI: ${harshUiCount} UI/tactile cue(s) exceed harshness red line (>4kHz >= 25% or centroid > 3000Hz).`
    );
  }

  for (const rl of redLines) issues.push(rl);
  const clampedScore = Math.max(0, Math.min(100, score));

  return {
    vaultDir,
    vaultApexPath,
    totalFiles,
    trueStereoCount,
    fakeStereoCount,
    fakeStereoRatio,
    negativeCorrCount,
    catalogPeakMismatchCount,
    maxCatalogPeakErrDb: Number(maxCatalogPeakErrDb.toFixed(2)),
    hardEndClickCount,
    severeEndClickCount,
    apexDriftFailCount,
    maxApexDriftMs: Number(maxApexDriftMs.toFixed(1)),
    harshUiCount,
    passed: clampedScore >= PATRICK_MIN_SCORE && redLines.length === 0,
    score: clampedScore,
    redLines,
    issues,
    warnings,
    files: fileAudits,
  };
}

// ============================================================================
// Patrick Quality Gate Scorecard (0-100 + Hard Red Lines)
// ============================================================================

function computePatrickQualityGate(params: {
  audioAudit: AudioSoundstageAudit | null;
  vaultAudit: VaultIntegrityAudit | null;
  audioSyncPassed: boolean;
  isNarrated?: boolean;
}): PatrickQualityGateResult {
  const { audioAudit, vaultAudit, audioSyncPassed, isNarrated = false } = params;
  const redLines: string[] = [];

  // Vault-only mode (no rendered MP4 / audio file yet)
  if (!audioAudit) {
    if (vaultAudit) {
      return {
        passed: vaultAudit.passed && audioSyncPassed,
        minPassingScore: PATRICK_MIN_SCORE,
        patrickScore: vaultAudit.score,
        redLines: [...vaultAudit.redLines, ...(audioSyncPassed ? [] : ["AUDIO_SYNC_FAIL"])],
        breakdown: {
          loudnessMastering: { score: 0, max: 0 },
          stereoSoundstage: { score: 0, max: 0 },
          spectralWarmth: { score: 0, max: 0 },
          dynamicsAndCadence: { score: 0, max: 0 },
          vaultIntegrity: { score: vaultAudit.score, max: 100 },
        },
      };
    }
    return {
      passed: false,
      minPassingScore: PATRICK_MIN_SCORE,
      patrickScore: 0,
      redLines: ["NO_AUDIO_OR_VAULT_AUDITED"],
      breakdown: {
        loudnessMastering: { score: 0, max: 20 },
        stereoSoundstage: { score: 0, max: 22 },
        spectralWarmth: { score: 0, max: 22 },
        dynamicsAndCadence: { score: 0, max: 14 },
      },
    };
  }

  // 1. Loudness & Mastering Headroom (20 pts raw)
  let loudScore = 0;
  const I = audioAudit.loudness.integratedLufs;
  const TP = audioAudit.loudness.truePeakDbtp;
  const LRA = audioAudit.loudness.lraLu;

  if (I !== null) {
    if (I >= -15.0 && I <= -13.0) loudScore += 10;
    else if (I >= -16.0 && I <= -11.5) loudScore += 6;
    else {
      redLines.push(
        `LUFS_OUT_OF_RANGE: Integrated loudness ${I.toFixed(1)} LUFS is outside [-16.0, -11.5] LUFS.`
      );
    }
  } else {
    redLines.push("LUFS_MISSING: Could not measure EBU R128 integrated loudness.");
  }

  if (TP !== null) {
    if (TP <= -1.0) loudScore += 5;
    else if (TP <= -0.5) loudScore += 3;
    else {
      redLines.push(`TRUE_PEAK_HOT: True peak ${TP.toFixed(2)} dBTP exceeds -0.5 dBTP ceiling.`);
    }
  }

  if (audioAudit.loudness.clippedSamples > 0) {
    redLines.push(`AUDIO_CLIPPING: Detected ${audioAudit.loudness.clippedSamples} clipped PCM samples.`);
  }

  if (LRA !== null) {
    if (LRA >= 3.5 && LRA <= 9.5) loudScore += 5;
    else if ((LRA >= 2.5 && LRA < 3.5) || (LRA > 9.5 && LRA <= 12.5)) loudScore += 3;
    else if (LRA < 2.5 && audioAudit.durationSec >= 10) {
      loudScore += 1;
      redLines.push(
        `CRUSHED_DYNAMICS: LRA ${LRA.toFixed(1)} LU < 2.5 LU minimum breathing threshold.`
      );
    } else {
      loudScore += 2;
    }
  }

  // 2. Stereo Soundstage & Spatial Width (22 pts raw)
  let stereoScore = 0;
  const corr = audioAudit.stereo.correlation;
  const sm = audioAudit.stereo.sideMidRatio;

  if (corr < 0) {
    redLines.push(`PHASE_INVERTED: Stereo correlation ${corr} < 0 (phase cancellation!).`);
  } else if (corr >= 0.3 && corr <= 0.85) {
    stereoScore += 11;
  } else if (corr > 0.85 && corr <= 0.92) {
    stereoScore += 6;
  } else if (corr < 0.3) {
    stereoScore += 7;
  } else {
    redLines.push(`DEAD_MONO: Stereo correlation ${corr} > 0.92 red line (dead mono soundstage).`);
  }

  if (sm >= 0.25) stereoScore += 11;
  else if (sm >= 0.15) stereoScore += 7;
  else if (sm >= 0.12) stereoScore += 4;
  else {
    redLines.push(`NARROW_STEREO: Side/Mid ratio ${sm} < 0.12 red line (insufficient stereo width).`);
  }

  // 3. 5-Band Spectral Warmth & Non-Fatigue (22 pts raw)
  let specScore = 0;
  const sp = audioAudit.spectrum;
  const lowWarmthPct = sp.sub20_120Pct + sp.warmth120_600Pct;

  if (sp.centroidHz <= 650) specScore += 8;
  else if (sp.centroidHz <= 800) specScore += 5;
  else if (sp.centroidHz <= 950) specScore += 2;
  else {
    redLines.push(
      `SPECTRAL_BRIGHTNESS_FATIGUE: Spectral centroid ${sp.centroidHz} Hz > 950 Hz ceiling (tinny/fatiguing).`
    );
  }

  const minSubRedLine = isNarrated ? 10 : 15;
  if (lowWarmthPct >= 60 && sp.sub20_120Pct >= minSubRedLine) specScore += 7;
  else if (lowWarmthPct >= 48 && sp.sub20_120Pct >= minSubRedLine) specScore += 4;
  else {
    specScore += 1;
    if (sp.sub20_120Pct < minSubRedLine) {
      redLines.push(
        `MISSING_SUB_WARMTH: Sub 20-120Hz energy ${sp.sub20_120Pct}% < ${minSubRedLine}% minimum warmth foundation.`
      );
    }
  }

  if (sp.presenceHarsh2500_6500Pct <= 14 && sp.airGt6500Pct <= 5 && sp.harshGt4000Pct <= 8) {
    specScore += 7;
  } else if (sp.presenceHarsh2500_6500Pct <= 22 && sp.harshGt4000Pct <= 14) {
    specScore += 4;
  } else {
    redLines.push(
      `SPECTRAL_HARSHNESS: Harshness too high (2.5-6.5kHz=${sp.presenceHarsh2500_6500Pct}%, >4kHz=${sp.harshGt4000Pct}%, Air>6.5kHz=${sp.airGt6500Pct}%).`
    );
  }

  // 4. Dynamics, Breathing Room & Motion Cadence (14 pts raw)
  let dynScore = 0;
  const fps = audioAudit.video?.fps ?? null;
  if (fps === null) {
    // Pure audio stem audit: grant full cadence slot proportionally
    dynScore += 8;
  } else if (fps >= 59 || (fps >= 23.5 && fps <= 24.5)) {
    dynScore += 8;
  } else if (fps >= 29.5 && fps <= 30.5) {
    dynScore += 5;
  } else {
    dynScore += 3;
  }

  if (audioSyncPassed) {
    dynScore += 3;
  } else {
    redLines.push("AUDIO_SYNC_FAIL: Narration/BGM timing sync check failed.");
  }

  if (
    (LRA !== null && LRA >= 3.5) ||
    audioAudit.dynamics.silenceVacuumCount >= 1 ||
    audioAudit.dynamics.quietWindowPct >= 3.0
  ) {
    dynScore += 3;
  } else {
    dynScore += 1;
  }

  const audioRawScore = loudScore + stereoScore + specScore + dynScore; // out of 78

  if (vaultAudit) {
    const vaultPts = Math.round((vaultAudit.score / 100) * 22);
    for (const rl of vaultAudit.redLines) redLines.push(rl);
    const total = Math.max(0, Math.min(100, audioRawScore + vaultPts));
    return {
      passed: total >= PATRICK_MIN_SCORE && redLines.length === 0,
      minPassingScore: PATRICK_MIN_SCORE,
      patrickScore: total,
      redLines,
      breakdown: {
        loudnessMastering: { score: loudScore, max: 20 },
        stereoSoundstage: { score: stereoScore, max: 22 },
        spectralWarmth: { score: specScore, max: 22 },
        dynamicsAndCadence: { score: dynScore, max: 14 },
        vaultIntegrity: { score: vaultPts, max: 22 },
      },
    };
  }

  // Standalone audio-audit (no vault weight): normalize 78 pts -> 100 pts cleanly
  const normalized = Math.max(0, Math.min(100, Math.round((audioRawScore / 78) * 100)));
  return {
    passed: normalized >= PATRICK_MIN_SCORE && redLines.length === 0,
    minPassingScore: PATRICK_MIN_SCORE,
    patrickScore: normalized,
    redLines,
    breakdown: {
      loudnessMastering: { score: loudScore, max: 20 },
      stereoSoundstage: { score: stereoScore, max: 22 },
      spectralWarmth: { score: specScore, max: 22 },
      dynamicsAndCadence: { score: dynScore, max: 14 },
    },
  };
}

// ============================================================================
// BGM Resolution (Supports bgm.mp3, bgm.wav, bgm.m4a, and bgm/ multi-stems!)
// ============================================================================

function resolveProjectBgm(projectDir: string): {
  mode: "none" | "single" | "stems";
  label: string;
  files: string[];
  durationMs: number | null;
  warnings: string[];
} {
  const warnings: string[] = [];

  // 1. Check multi-stem bgm/ folder
  const bgmDir = path.join(projectDir, "bgm");
  if (fs.existsSync(bgmDir) && fs.statSync(bgmDir).isDirectory()) {
    const stemFiles = fs
      .readdirSync(bgmDir)
      .filter((f) => AUDIO_EXTENSIONS.has(path.extname(f).toLowerCase()))
      .sort()
      .map((f) => path.join(bgmDir, f));

    if (stemFiles.length > 0) {
      const durations = stemFiles.map((f) => ({
        file: path.basename(f),
        ms: probeDurationMs(f),
      }));
      const maxDur = Math.max(...durations.map((d) => d.ms));
      const minDur = Math.min(...durations.map((d) => d.ms));
      if (durations.length > 1 && maxDur - minDur > 1000) {
        warnings.push(
          `BGM stem duration mismatch in bgm/: min=${minDur}ms vs max=${maxDur}ms (delta ${maxDur - minDur}ms).`
        );
      }
      return {
        mode: "stems",
        label: `bgm/ (${stemFiles.length} stems: ${durations.map((d) => d.file).join(", ")})`,
        files: stemFiles,
        durationMs: maxDur,
        warnings,
      };
    }
  }

  // 2. Check single bgm.* file (wav preferred over mp3 if both exist)
  const singleCandidates = ["bgm.wav", "bgm.mp3", "bgm.m4a", "bgm.ogg", "bgm.flac"];
  for (const name of singleCandidates) {
    const p = path.join(projectDir, name);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      return {
        mode: "single",
        label: name,
        files: [p],
        durationMs: probeDurationMs(p),
        warnings,
      };
    }
  }

  return { mode: "none", label: "none", files: [], durationMs: null, warnings };
}

// ============================================================================
// Contact Sheet Stitching + Batch Runner
// ============================================================================

function stitchContactSheet(
  tilePaths: string[],
  cols: number,
  tileW: number,
  tileH: number,
  outPath: string
): void {
  if (tilePaths.length === 0) return;
  const inputs = tilePaths.flatMap((p) => ["-i", p]);
  let filterComplex: string;
  if (tilePaths.length === 1) {
    filterComplex = `[0:v]scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease,pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#050b16,setsar=1[out]`;
  } else {
    const scaled = tilePaths.map(
      (_, i) =>
        `[${i}:v]scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease,pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#050b16,setsar=1[v${i}]`
    );
    const layout = tilePaths
      .map((_, i) => `${(i % cols) * tileW}_${Math.floor(i / cols) * tileH}`)
      .join("|");
    const stackInputs = tilePaths.map((_, i) => `[v${i}]`).join("");
    filterComplex = `${scaled.join(";")};${stackInputs}xstack=inputs=${tilePaths.length}:layout=${layout}:fill=#050b16[out]`;
  }

  const ff = spawnSync(
    "ffmpeg",
    ["-y", ...inputs, "-filter_complex", filterComplex, "-map", "[out]", "-q:v", "3", outPath],
    { encoding: "utf8" }
  );
  if (ff.status !== 0) {
    throw new Error(`ffmpeg contact sheet failed for ${path.basename(outPath)}:\n${ff.stderr}`);
  }
}

async function runInBatches<T>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    await Promise.all(batch.map(worker));
  }
}

function logAudioAuditSummary(audit: AudioSoundstageAudit): void {
  const fpsStr = audit.video?.fps ? `${audit.video.width}x${audit.video.height}@${audit.video.fps}fps` : "audio-only";
  console.log(`[harmora:qa] Audio & Soundstage Audit -> ${path.basename(audit.file)} (${fpsStr}, ${audit.durationSec}s)`);
  console.log(
    `  Loudness: I=${audit.loudness.integratedLufs ?? "N/A"} LUFS | LRA=${audit.loudness.lraLu ?? "N/A"} LU | TPK=${audit.loudness.truePeakDbtp ?? "N/A"} dBTP | Clipped=${audit.loudness.clippedSamples}`
  );
  console.log(
    `  Stereo:   ST_COR=${audit.stereo.correlation} | Side/Mid=${audit.stereo.sideMidRatio} | MonoCollapsed=${audit.stereo.monoCollapsed}`
  );
  console.log(
    `  Spectrum: Centroid=${audit.spectrum.centroidHz}Hz | Sub(20-120)=${audit.spectrum.sub20_120Pct}% | Warm(120-600)=${audit.spectrum.warmth120_600Pct}% | Body(600-2.5k)=${audit.spectrum.body600_2500Pct}% | Pres/Harsh(2.5-6.5k)=${audit.spectrum.presenceHarsh2500_6500Pct}% | Air(>6.5k)=${audit.spectrum.airGt6500Pct}%`
  );
  console.log(
    `  Dynamics: Quiet(<-35dB)=${audit.dynamics.quietWindowPct}% | SilenceVacuums(>=140ms)=${audit.dynamics.silenceVacuumCount}`
  );
}

function logVaultAuditSummary(vault: VaultIntegrityAudit): void {
  console.log(
    `[harmora:qa] SFX Vault Integrity -> ${vault.totalFiles} WAVs (${vault.trueStereoCount} true stereo, ${vault.fakeStereoCount} fake stereo)`
  );
  console.log(
    `  Vault Metrics: NegCorr=${vault.negativeCorrCount} | PeakDrift(>1.5dB)=${vault.catalogPeakMismatchCount} (max ${vault.maxCatalogPeakErrDb}dB) | EndClicks(>-45dB)=${vault.hardEndClickCount} | ApexDrift(>=15ms)=${vault.apexDriftFailCount} (max ${vault.maxApexDriftMs}ms) | HarshUI=${vault.harshUiCount}`
  );
  const offenders = vault.files.filter((f) => f.violations.length > 0);
  if (offenders.length > 0) {
    console.log(`  Top Offenders (${offenders.length}/${vault.totalFiles} files with violations):`);
    for (const f of offenders.slice(0, 12)) {
      console.log(`    - ${f.name}.wav: ${f.violations.join(", ")}`);
    }
    if (offenders.length > 12) {
      console.log(`    ... and ${offenders.length - 12} more.`);
    }
  }
  console.log(
    `  Vault Score:   ${vault.score}/100 (${vault.passed ? "PASS" : "FAIL"})`
  );
}

function logPatrickGate(gate: PatrickQualityGateResult): void {
  console.log(
    `[harmora:qa] PATRICK QUALITY GATE: ${gate.patrickScore}/100 (min ${gate.minPassingScore}) -> ${gate.passed ? "PASS" : "FAIL"}`
  );
  if (gate.redLines.length > 0) {
    console.error(`[harmora:qa] RED-LINE VIOLATIONS (${gate.redLines.length}):`);
    for (const rl of gate.redLines) {
      console.error(`  [RED LINE] ${rl}`);
    }
  }
}

// ============================================================================
// Main CLI Entrypoint
// ============================================================================

async function main() {
  const tStart = Date.now();
  const { flags } = parseArgs(process.argv.slice(2));
  const runtimeDir = resolveRuntimeDir(getStringFlag(flags, "cache-dir"));
  const audioAuditFileFlag = getStringFlag(flags, "audio-audit");
  const auditVaultFlag = hasFlag(flags, "audit-vault");
  const vaultDirFlag = getStringFlag(flags, "vault-dir");
  const hasProjectFlag = hasFlag(flags, "project");
  const skipStills = hasFlag(flags, "skip-stills");
  const outReportFlag = getStringFlag(flags, "out");
  const isNarratedFlag = hasFlag(flags, "narrated");

  // --------------------------------------------------------------------------
  // Standalone Mode: --audio-audit <file> and/or --audit-vault (no --project)
  // --------------------------------------------------------------------------
  if (!hasProjectFlag && (audioAuditFileFlag || auditVaultFlag)) {
    let audioAudit: AudioSoundstageAudit | null = null;
    let vaultAudit: VaultIntegrityAudit | null = null;

    if (audioAuditFileFlag) {
      const targetFile = path.resolve(audioAuditFileFlag);
      if (!fs.existsSync(targetFile)) {
        throw new Error(`--audio-audit target does not exist: ${targetFile}`);
      }
      audioAudit = probeAudioSoundstage(targetFile);
      logAudioAuditSummary(audioAudit);
    }

    if (auditVaultFlag) {
      const vaultDir = resolveVaultDir(vaultDirFlag, runtimeDir);
      if (!vaultDir) {
        throw new Error("Could not locate SFX vault directory (CATALOG.json). Pass --vault-dir <dir>.");
      }
      vaultAudit = auditSfxVault(vaultDir, runtimeDir);
      logVaultAuditSummary(vaultAudit);
    }

    const patrickGate = computePatrickQualityGate({
      audioAudit,
      vaultAudit,
      audioSyncPassed: true,
      isNarrated: isNarratedFlag,
    });
    logPatrickGate(patrickGate);

    const standaloneReport = {
      passed: patrickGate.passed,
      patrickScore: patrickGate.patrickScore,
      redLines: patrickGate.redLines,
      patrickGate,
      audioAudit,
      vaultAudit,
      timingMs: { totalMs: Date.now() - tStart },
    };

    if (outReportFlag) {
      const outPath = path.resolve(outReportFlag);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(standaloneReport, null, 2));
      console.log(`[harmora:qa] Wrote audit report -> ${outPath}`);
    }

    if (!patrickGate.passed) {
      process.exit(1);
    }
    return;
  }

  // --------------------------------------------------------------------------
  // Standard Project QA Mode (--project <dir>)
  // --------------------------------------------------------------------------
  const projectDir = resolveProjectDir(flags);

  process.chdir(runtimeDir);
  const { slot, entryPoint, tsconfigPath, syncedTiming } = syncActiveProject(
    projectDir,
    runtimeDir
  );

  const rawTiming = syncedTiming;
  const timing = applyRenderOverrides(rawTiming, flags);
  const narrationPath = path.join(projectDir, "narration.mp3");

  // 1. TypeScript check
  const tscBin = path.join(runtimeDir, "node_modules", "typescript", "bin", "tsc");
  const tscRes = spawnSync(
    process.execPath,
    [tscBin, "--noEmit", "-p", tsconfigPath],
    { cwd: runtimeDir, encoding: "utf8" }
  );

  const tscPassed = tscRes.status === 0;
  const tscOutput = `${tscRes.stdout || ""}${tscRes.stderr || ""}`.trim();

  if (!tscPassed) {
    console.error("[harmora:qa] TypeScript check FAILED:\n" + tscOutput);
  } else {
    console.log("[harmora:qa] TypeScript check passed.");
  }

  // 2. Audio & timing sync check (supports bgm.wav, bgm.mp3, bgm.m4a, and bgm/ multi-stem folders!)
  const isSilent = rawTiming.provider === "silent";
  const bgmInfo = resolveProjectBgm(projectDir);
  const actualDurationMs = isSilent
    ? bgmInfo.durationMs ?? rawTiming.totalDurationMs
    : probeDurationMs(narrationPath);
  const deltaMs = Math.abs(actualDurationMs - rawTiming.totalDurationMs);
  const issues: string[] = [];
  const warnings: string[] = [...bgmInfo.warnings];

  if (deltaMs > 500) {
    issues.push(
      `Audio duration mismatch: ${isSilent ? bgmInfo.label : "narration.mp3"} is ${actualDurationMs}ms, timing.json totalDurationMs is ${rawTiming.totalDurationMs}ms (delta ${deltaMs}ms > 500ms).`
    );
  }

  if (!isSilent && rawTiming.words.length === 0) {
    issues.push("timing.json contains 0 word tokens; captions will be empty.");
  } else if (rawTiming.words.length > 0) {
    for (const w of rawTiming.words) {
      if (w.startMs < 0 || w.endMs <= w.startMs || w.endMs > actualDurationMs + 500) {
        issues.push(`Invalid word token timing for "${w.text}": [${w.startMs}, ${w.endMs}]`);
        break;
      }
    }
    const dashWord = rawTiming.words.find((w) => /[—–]/.test(w.text));
    if (dashWord) {
      warnings.push(
        `Caption hygiene: found em/en-dash in "${dashWord.text}" — replace with comma or period.`
      );
    }
  }

  let frameCursor = 0;
  for (const scene of rawTiming.scenes) {
    if (scene.startFrame !== frameCursor) {
      issues.push(
        `Scene "${scene.id}" startFrame ${scene.startFrame} != expected ${frameCursor} (gap or overlap).`
      );
      break;
    }
    frameCursor += scene.durationInFrames;
  }
  if (frameCursor !== rawTiming.totalFrames) {
    issues.push(
      `Sum of scene durationInFrames (${frameCursor}) != timing.totalFrames (${rawTiming.totalFrames}).`
    );
  }

  const minDurMs = 10_000;
  if (actualDurationMs < minDurMs) {
    warnings.push(`Video duration ${(actualDurationMs / 1000).toFixed(1)}s is shorter than ${(minDurMs / 1000).toFixed(0)}s.`);
  } else if (actualDurationMs > 90_000) {
    warnings.push(`Video duration ${(actualDurationMs / 1000).toFixed(1)}s exceeds 90s.`);
  }

  // 2b. Per-SFX Loudness Balance Audit (flags sustained horns/whistles/ambiences louder than narration!)
  const projectSfxDir = path.join(projectDir, "media", "sfx");
  if (fs.existsSync(projectSfxDir)) {
    const sfxWavs = fs.readdirSync(projectSfxDir).filter((f) => /\.wav$/i.test(f));
    for (const wav of sfxWavs) {
      const probe = spawnSync(
        "ffmpeg",
        ["-i", path.join(projectSfxDir, wav), "-af", "volumedetect", "-f", "null", "-"],
        { encoding: "utf8" }
      );
      const mm = (probe.stderr || "").match(/mean_volume:\s*([-\d.]+)\s*dB/i);
      const meanDb = mm ? parseFloat(mm[1]) : -22;
      if (Number.isFinite(meanDb) && meanDb > -16.5) {
        warnings.push(
          `Loud SFX "${wav}" (mean RMS ${meanDb.toFixed(1)} dB > -16.5 dB ceiling — will overpower voice!). Run: node skills/harmora/scripts/harmora.mjs sfx balance --project "${projectDir}"`
        );
      }
    }
  }

  const audioSyncPassed = issues.length === 0;
  if (!audioSyncPassed) {
    console.error("[harmora:qa] Audio/timing sync FAILED:", issues.join(" | "));
  } else {
    console.log(
      `[harmora:qa] Audio/timing sync passed (duration ${(actualDurationMs / 1000).toFixed(2)}s, bgm=${bgmInfo.label}, ${timing.totalFrames} frames @ ${timing.fps}fps, ${timing.width}x${timing.height}, delta ${deltaMs}ms).`
    );
  }
  for (const w of warnings) {
    console.warn(`[harmora:qa] Warning: ${w}`);
  }

  // 2c. Quantitative Audio & Soundstage QA (auto-probes output.mp4 or --audio-audit target)
  let audioAuditTarget: string | null = null;
  if (audioAuditFileFlag) {
    audioAuditTarget = path.resolve(audioAuditFileFlag);
  } else {
    const defaultMp4 = path.join(projectDir, "output.mp4");
    if (fs.existsSync(defaultMp4)) {
      audioAuditTarget = defaultMp4;
    }
  }

  let audioAudit: AudioSoundstageAudit | null = null;
  if (audioAuditTarget && fs.existsSync(audioAuditTarget)) {
    audioAudit = probeAudioSoundstage(audioAuditTarget);
    logAudioAuditSummary(audioAudit);
  } else {
    console.log(
      "[harmora:qa] No rendered output.mp4 found yet — skipping full-mix audio soundstage probe (re-run after render or pass --audio-audit <file>)."
    );
  }

  // 2d. SFX Vault Integrity Audit (automatic whenever vault is present, or explicitly via --audit-vault)
  const vaultDir = resolveVaultDir(vaultDirFlag, runtimeDir);
  let vaultAudit: VaultIntegrityAudit | null = null;
  if (vaultDir) {
    vaultAudit = auditSfxVault(vaultDir, runtimeDir);
    logVaultAuditSummary(vaultAudit);
  } else if (auditVaultFlag) {
    throw new Error("Requested --audit-vault, but could not locate SFX vault directory.");
  }

  const patrickGate = computePatrickQualityGate({
    audioAudit,
    vaultAudit,
    audioSyncPassed,
    isNarrated: !isSilent,
  });
  logPatrickGate(patrickGate);

  // 3. Parallel Keyframe Stills + 2x2 Transition Filmstrips
  const qaFramesDir = path.join(projectDir, "qa-frames");
  const exportedFrames: QaFrameEntry[] = [];
  const exportedSheets: QaSheetEntry[] = [];
  let bundleMs = 0;
  let stillsMs = 0;
  let cacheHit = false;

  if (tscPassed && !skipStills) {
    fs.mkdirSync(qaFramesDir, { recursive: true });
    for (const existing of fs.readdirSync(qaFramesDir)) {
      if (existing.endsWith(".png") || existing.endsWith(".jpg")) {
        fs.unlinkSync(path.join(qaFramesDir, existing));
      }
    }

    const bundleInfo = await getOrBuildBundle(runtimeDir, slot, entryPoint);
    const serveUrl = bundleInfo.serveUrl;
    bundleMs = bundleInfo.bundleMs;
    cacheHit = bundleInfo.cacheHit;
    console.log(
      `[harmora:qa] Bundle ready (${cacheHit ? "cache hit" : `${(bundleMs / 1000).toFixed(2)}s`}).`
    );

    const tStills = Date.now();
    let browser: Awaited<ReturnType<typeof openBrowser>>;
    try {
      browser = await openBrowser("chrome", { chromiumOptions: { gl: "angle" } });
    } catch (err) {
      console.warn(
        `[harmora:qa] ANGLE browser launch failed (${err instanceof Error ? err.message : String(err)}); falling back to default chrome...`
      );
      browser = await openBrowser("chrome");
    }

    try {
      const composition = await selectComposition({
        serveUrl,
        id: "Harmora",
        inputProps: { timing },
        puppeteerInstance: browser,
      });

      const stillJobs: Array<{
        label: string;
        sceneId: string;
        frame: number;
        outPath: string;
        scale: number;
      }> = [];

      const bridgeJobs: Array<{
        idx: number;
        label: string;
        sceneId: string;
        anchorFrame: number;
        subFrames: Array<{ frame: number; outPath: string }>;
        stripPath: string;
      }> = [];

      for (let i = 0; i < timing.scenes.length; i++) {
        const s = timing.scenes[i];

        if (i > 0) {
          const prev = timing.scenes[i - 1];
          const label = `bridge-${String(i).padStart(2, "0")}-${prev.id}-to-${s.id}`;
          const offsets = [-6, 0, 6, 12];
          const subFrames = offsets.map((off, subIdx) => ({
            frame: Math.max(0, Math.min(timing.totalFrames - 1, s.startFrame + off)),
            outPath: path.join(qaFramesDir, `.tmp-${label}-${subIdx}.jpg`),
          }));
          bridgeJobs.push({
            idx: i,
            label,
            sceneId: s.id,
            anchorFrame: s.startFrame,
            subFrames,
            stripPath: path.join(qaFramesDir, `${label}.jpg`),
          });
        }

        const earlyFrame = Math.min(
          timing.totalFrames - 1,
          s.startFrame + Math.round(s.durationInFrames * 0.2)
        );
        const midFrame = Math.min(
          timing.totalFrames - 1,
          s.startFrame + Math.round(s.durationInFrames * 0.5)
        );
        const lateFrame = Math.min(
          timing.totalFrames - 1,
          s.startFrame + Math.round(s.durationInFrames * 0.8)
        );

        const idxPad = String(i + 1).padStart(2, "0");
        const earlyLabel = `${idxPad}a-${s.id}-early`;
        const midLabel = `${idxPad}b-${s.id}-mid`;
        const lateLabel = `${idxPad}c-${s.id}-late`;

        stillJobs.push(
          {
            label: earlyLabel,
            sceneId: s.id,
            frame: earlyFrame,
            outPath: path.join(qaFramesDir, `${earlyLabel}.jpg`),
            scale: 0.5,
          },
          {
            label: midLabel,
            sceneId: s.id,
            frame: midFrame,
            outPath: path.join(qaFramesDir, `${midLabel}.jpg`),
            scale: 0.5,
          },
          {
            label: lateLabel,
            sceneId: s.id,
            frame: lateFrame,
            outPath: path.join(qaFramesDir, `${lateLabel}.jpg`),
            scale: 0.5,
          }
        );
      }

      const lastScene = timing.scenes[timing.scenes.length - 1];
      const outroFrame = Math.max(0, timing.totalFrames - Math.max(12, Math.round(timing.fps * 0.6)));
      stillJobs.push({
        label: "99-outro-end",
        sceneId: lastScene?.id ?? "outro",
        frame: outroFrame,
        outPath: path.join(qaFramesDir, "99-outro-end.jpg"),
        scale: 0.5,
      });

      const allRenderJobs = [
        ...stillJobs,
        ...bridgeJobs.flatMap((b) =>
          b.subFrames.map((sf, subIdx) => ({
            label: `${b.label}-sub${subIdx}`,
            sceneId: b.sceneId,
            frame: sf.frame,
            outPath: sf.outPath,
            scale: 0.35,
          }))
        ),
      ];

      await runInBatches(allRenderJobs, 4, async (job) => {
        await renderStill({
          composition,
          serveUrl,
          output: job.outPath,
          frame: job.frame,
          scale: job.scale,
          imageFormat: "jpeg",
          jpegQuality: 88,
          inputProps: { timing },
          puppeteerInstance: browser,
        });
      });

      for (const sJob of stillJobs) {
        exportedFrames.push({
          label: sJob.label,
          kind: "still",
          sceneId: sJob.sceneId,
          frame: sJob.frame,
          timeSec: Number((sJob.frame / timing.fps).toFixed(2)),
          path: sJob.outPath,
        });
      }

      // Stitch 2x2 transition filmstrips via ffmpeg xstack
      for (const bJob of bridgeJobs) {
        const ffArgs = [
          "-y",
          ...bJob.subFrames.flatMap((sf) => ["-i", sf.outPath]),
          "-filter_complex",
          "xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0",
          "-q:v",
          "3",
          bJob.stripPath,
        ];
        const ff = spawnSync("ffmpeg", ffArgs, { encoding: "utf8" });
        for (const sf of bJob.subFrames) {
          fs.rmSync(sf.outPath, { force: true });
        }
        if (ff.status !== 0) {
          throw new Error(`ffmpeg filmstrip failed for ${bJob.label}:\n${ff.stderr}`);
        }
        exportedFrames.push({
          label: bJob.label,
          kind: "filmstrip",
          sceneId: bJob.sceneId,
          frame: bJob.anchorFrame,
          timeSec: Number((bJob.anchorFrame / timing.fps).toFixed(2)),
          path: bJob.stripPath,
        });
      }

      exportedFrames.sort((a, b) => a.frame - b.frame || a.label.localeCompare(b.label));

      // Stitch token-efficient aspect-aware QA contact sheets (2-3 sheets cover all scenes + bridges + outro)
      const isPortrait = timing.height > timing.width;
      const isSquare = timing.width === timing.height;
      const sceneTileW = isPortrait ? 360 : isSquare ? 540 : 640;
      const sceneTileH = isPortrait ? 640 : isSquare ? 540 : 360;
      const bridgeCols = isPortrait ? 3 : 2;
      const bridgeTileW = isPortrait ? 480 : isSquare ? 640 : 960;
      const bridgeTileH = isPortrait ? 854 : isSquare ? 640 : 540;

      const sceneStills = stillJobs.filter((j) => j.label !== "99-outro-end");
      for (let chunkIdx = 0; chunkIdx < sceneStills.length; chunkIdx += 9) {
        const chunk = sceneStills.slice(chunkIdx, chunkIdx + 9);
        const sheetNum = Math.floor(chunkIdx / 9) + 1;
        const sheetLabel = `sheet-scenes-${sheetNum}`;
        const sheetPath = path.join(qaFramesDir, `${sheetLabel}.jpg`);
        stitchContactSheet(
          chunk.map((c) => c.outPath),
          3,
          sceneTileW,
          sceneTileH,
          sheetPath
        );
        exportedSheets.push({
          label: sheetLabel,
          path: sheetPath,
          covers: chunk.map((c) => c.label),
        });
      }

      const bridgeAndOutro = [
        ...bridgeJobs.map((b) => ({ label: b.label, path: b.stripPath })),
        ...stillJobs
          .filter((j) => j.label === "99-outro-end")
          .map((j) => ({ label: j.label, path: j.outPath })),
      ];
      if (bridgeAndOutro.length > 0) {
        const bridgeSheetPath = path.join(qaFramesDir, "sheet-bridges.jpg");
        stitchContactSheet(
          bridgeAndOutro.map((item) => item.path),
          bridgeCols,
          bridgeTileW,
          bridgeTileH,
          bridgeSheetPath
        );
        exportedSheets.push({
          label: "sheet-bridges",
          path: bridgeSheetPath,
          covers: bridgeAndOutro.map((item) => item.label),
        });
      }
    } finally {
      await browser.close({ silent: false });
    }

    stillsMs = Date.now() - tStills;
    console.log(
      `[harmora:qa] Exported ${exportedFrames.length} QA artifacts + ${exportedSheets.length} contact sheets in ${(stillsMs / 1000).toFixed(2)}s.`
    );
  }

  const totalMs = Date.now() - tStart;
  // Enforce Patrick Quality Gate whenever a rendered output.mp4 (or --audio-audit / --audit-vault) is audited!
  const enforcePatrickGate = Boolean(audioAudit) || auditVaultFlag;
  const passed = tscPassed && audioSyncPassed && (!enforcePatrickGate || patrickGate.passed);

  const report = {
    passed,
    patrickScore: patrickGate.patrickScore,
    redLines: patrickGate.redLines,
    patrickGate,
    timingMs: { bundleMs, stillsMs, totalMs, cacheHit },
    tsc: { passed: tscPassed, output: tscOutput },
    audioSync: {
      passed: audioSyncPassed,
      actualDurationMs,
      timingDurationMs: rawTiming.totalDurationMs,
      deltaMs,
      bgmSource: bgmInfo.label,
      issues,
      warnings,
    },
    audioAudit,
    vaultAudit: vaultAudit
      ? {
          ...vaultAudit,
          // Keep qa-report.json concise by surfacing only violating files in project reports
          violatingFiles: vaultAudit.files.filter((f) => f.violations.length > 0),
          files: undefined,
        }
      : null,
    sheets: exportedSheets,
    frames: exportedFrames,
  };

  const reportPath = outReportFlag ? path.resolve(outReportFlag) : path.join(projectDir, "qa-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(
    `[harmora:qa] Complete in ${(totalMs / 1000).toFixed(2)}s -> ${reportPath}`
  );

  if (!passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[harmora:qa] Error:", err);
  process.exit(1);
});

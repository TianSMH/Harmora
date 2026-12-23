import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
import type { TimingData, WordToken } from "../src/core/types";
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
// Types — Patrick Quality Gate v2
// ============================================================================

type SfxRealismClass = "whoosh" | "keystroke" | "tonal" | "sub" | "foley";

type PatrickGateStatus =
  | "PASS"
  | "FAIL"
  | "PRE_RENDER_PROVISIONAL"
  | "VAULT_ONLY_PASS"
  | "VAULT_ONLY_FAIL";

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
  subLt150Pct: number;
  warmth120_600Pct: number;
  lowMudLt600Pct: number;
  body600_2500Pct: number;
  presence1500_5500Pct: number;
  air1500_6000Pct: number;
  crisp2500_6000Pct: number;
  presenceHarsh2500_6500Pct: number;
  airGt6500Pct: number;
  harshGt4000Pct: number;
  flatness300_8k: number;
  flatnessPower300_8k: number;
  antiSineFlatness200_6k: number;
  peakToMedianDb: number;
}

interface TransientPhysicsMetrics {
  impulseCount: number;
  peakTimesMs: number[];
  attack10To100Ms: number;
  decay20DbMs: number;
  activeTail35DbMs: number;
  peakEnvMs: number;
}

interface VoiceClarityAudit {
  method: "reference-coherence" | "timing-pause-contrast" | "blind-pause-contrast";
  speechBandHz: [number, number];
  voiceSnrDb: number;
  pauseContrastSnrDb: number | null;
  alignmentLagMs: number | null;
  alignmentCorr: number | null;
  activeSpeechPct: number;
  targetRangeDb: [number, number];
  redLineFloorDb: number;
  passed: boolean;
  buried: boolean;
}

interface AudioSoundstageAudit {
  file: string;
  durationSec: number;
  isNarrated: boolean;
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
    maxCorrThreshold: number;
    minSideMidThreshold: number;
  };
  spectrum: FiveBandSpectrum;
  dynamics: {
    quietWindowPct: number;
    silenceVacuumCount: number;
  };
  voiceClarity: VoiceClarityAudit | null;
}

interface VaultFileAudit {
  name: string;
  filePath: string;
  category: string;
  realismClass: SfxRealismClass;
  isLegacyCached: boolean;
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
  transient: TransientPhysicsMetrics;
  realismPassed: boolean;
  violations: string[];
  warnings: string[];
}

interface VaultIntegrityAudit {
  vaultDir: string;
  catalogPresent: boolean;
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
  whooshCount: number;
  whooshFailCount: number;
  keystrokeCount: number;
  keystrokeFailCount: number;
  tonalCount: number;
  tonalFailCount: number;
  subCount: number;
  subWarmthPassCount: number;
  passed: boolean;
  score: number;
  redLines: string[];
  issues: string[];
  warnings: string[];
  files: VaultFileAudit[];
}

interface FrameColorStats {
  label: string;
  sceneId: string;
  frame: number;
  path: string;
  meanR: number;
  meanG: number;
  meanB: number;
  meanLuma: number;
  borderHueDeg: number | null;
  borderSaturation: number;
  borderChromaticPct: number;
}

interface VisualTransitionMetric {
  fromLabel: string;
  toLabel: string;
  fromSceneId: string;
  toSceneId: string;
  kind: "consecutive" | "scene-mid";
  deltaLuma: number;
  absDeltaLuma: number;
  deltaRgb: number;
  deltaHueDeg: number | null;
  intentionalFlipAllowed: boolean;
  whiplash: boolean;
  reason: string | null;
}

interface VisualCohesionAudit {
  source: "qa-frames" | "video-extract";
  frameCount: number;
  transitionCount: number;
  maxAbsDeltaLuma: number;
  maxDeltaRgb: number;
  maxHueDriftDeg: number | null;
  whiplashCount: number;
  acknowledgedPolarityFlips: number;
  hueWarningCount: number;
  passed: boolean;
  redLines: string[];
  warnings: string[];
  whiplashTransitions: VisualTransitionMetric[];
  frames: FrameColorStats[];
}

interface AuditionExportResult {
  mode: "solo" | "ab";
  path: string;
  candidateFile: string;
  referenceFile: string | null;
  startSec: number;
  clipDurationSec: number;
  totalDurationSec: number;
  sizeBytes: number;
  withinNativeBudget: boolean;
}

interface PatrickScoreBreakdown {
  loudnessMastering: { score: number; max: number };
  stereoSoundstage: { score: number; max: number };
  spectralWarmth: { score: number; max: number };
  voiceClarity?: { score: number; max: number };
  dynamicsAndCadence: { score: number; max: number };
  visualCohesion?: { score: number; max: number };
  vaultIntegrity?: { score: number; max: number };
}

interface PatrickQualityGateResult {
  gateVersion: "v2";
  status: PatrickGateStatus;
  passed: boolean;
  provisional: boolean;
  finalShipEligible: boolean;
  minPassingScore: number;
  patrickScore: number | null;
  redLines: string[];
  warnings: string[];
  breakdown: PatrickScoreBreakdown;
}

interface CatalogSoundEntry {
  name: string;
  category?: string;
  peakDb?: number;
  apexMs?: number;
  cue?: string;
  origin?: string;
  recommendedGainDb?: number;
}

const PATRICK_MIN_SCORE = 85;
const AUDIO_EXTENSIONS = new Set([".wav", ".mp3", ".m4a", ".ogg", ".flac"]);
const VISUAL_DELTA_LUMA_RED_LINE = 95;
const VISUAL_DELTA_RGB_RED_LINE = 160;
const VISUAL_HUE_DRIFT_WARN_DEG = 22;

// ============================================================================
// Pure TypeScript DSP: Radix-2 FFT/IFFT + COLA Spectrum + Transient Physics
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

function ifftRadix2(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 0; i < n; i++) im[i] = -im[i];
  fftRadix2(re, im);
  const invN = 1 / n;
  for (let i = 0; i < n; i++) {
    re[i] *= invN;
    im[i] = -im[i] * invN;
  }
}

function medianOfSorted(sorted: number[]): number {
  const len = sorted.length;
  if (len === 0) return 0;
  const mid = len >> 1;
  return len % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function quantileOfSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const clamped = Math.max(0, Math.min(1, q));
  const pos = clamped * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

/**
 * Computes COLA-accurate Welch PSD & full QA v2 spectral telemetry:
 * - Zero-pads by (N - hop) on both ends for short clips (colaPad=true) so sample-0
 *   attack transients of 30–60ms keystrokes receive exact uniform energy weighting!
 * - Computes 5-band warmth/presence/air shares + 1.5–5.5 kHz, 1.5–6 kHz, <150 Hz
 * - Computes 300–8000 Hz spectral flatness (magnitude + power) & 40–8000 Hz Peak-to-Median dB
 */
function computeFiveBandSpectrum(
  mono: Float32Array,
  sampleRate: number,
  hopSize: number,
  colaPad = false
): FiveBandSpectrum {
  const N = 2048;
  const half = N >> 1;
  const hann = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    hann[k] = 0.5 * (1 - Math.cos((2 * Math.PI * k) / (N - 1)));
  }

  const pwr = new Float64Array(half + 1);
  const re = new Float64Array(N);
  const im = new Float64Array(N);

  const hop = Math.max(256, hopSize);
  const pad = colaPad ? N - hop : 0;
  const startMin = -pad;
  const startMax = Math.max(0, mono.length + pad - N);

  let frameCount = 0;
  for (let start = startMin; start <= startMax; start += hop) {
    let frameEnergy = 0;
    for (let k = 0; k < N; k++) {
      const idx = start + k;
      const sample = idx >= 0 && idx < mono.length ? mono[idx] : 0;
      const w = sample * hann[k];
      re[k] = w;
      im[k] = 0;
      frameEnergy += w * w;
    }
    if (frameEnergy <= 1e-20) continue;
    fftRadix2(re, im);
    for (let k = 1; k <= half; k++) {
      pwr[k] += re[k] * re[k] + im[k] * im[k];
    }
    frameCount++;
  }

  let totalPwr = 0;
  for (let k = 1; k <= half; k++) totalPwr += pwr[k];

  if (totalPwr <= 1e-18 || frameCount === 0) {
    return {
      centroidHz: 0,
      rolloff85Hz: 0,
      sub20_120Pct: 0,
      subLt150Pct: 0,
      warmth120_600Pct: 0,
      lowMudLt600Pct: 0,
      body600_2500Pct: 0,
      presence1500_5500Pct: 0,
      air1500_6000Pct: 0,
      crisp2500_6000Pct: 0,
      presenceHarsh2500_6500Pct: 0,
      airGt6500Pct: 0,
      harshGt4000Pct: 0,
      flatness300_8k: 0,
      flatnessPower300_8k: 0,
      antiSineFlatness200_6k: 0,
      peakToMedianDb: 0,
    };
  }

  const binHz = sampleRate / N;
  let weightedFreq = 0;
  let cum = 0;
  let rolloff85Hz = sampleRate / 2;
  let rolloffFound = false;

  let subE = 0;
  let sub150E = 0;
  let warmthE = 0;
  let lowMud600E = 0;
  let bodyE = 0;
  let presence1500_5500E = 0;
  let air1500_6000E = 0;
  let crisp2500_6000E = 0;
  let presenceE = 0;
  let airE = 0;
  let harsh4kE = 0;

  // Flatness (300–8000 Hz, 200–6000 Hz) & Peak-to-Median (40–8000 Hz)
  let logMagSum = 0;
  let magSum = 0;
  let logPwrSum = 0;
  let pwr300_8kSum = 0;
  let bins300_8k = 0;

  let logPwr200_6kSum = 0;
  let pwr200_6kSum = 0;
  let bins200_6k = 0;

  const db40_8k: number[] = [];
  let maxDb40_8k = -240;

  for (let k = 1; k <= half; k++) {
    const f = k * binHz;
    const e = pwr[k];
    weightedFreq += f * e;
    cum += e;
    if (!rolloffFound && cum >= 0.85 * totalPwr) {
      rolloff85Hz = f;
      rolloffFound = true;
    }

    if (f < 150) sub150E += e;
    if (f >= 20 && f < 600) lowMud600E += e;
    if (f >= 20 && f < 120) subE += e;
    else if (f >= 120 && f < 600) warmthE += e;
    else if (f >= 600 && f < 2500) bodyE += e;
    else if (f >= 2500 && f < 6500) presenceE += e;
    else if (f >= 6500) airE += e;

    if (f >= 1500 && f <= 5500) presence1500_5500E += e;
    if (f >= 1500 && f <= 6000) air1500_6000E += e;
    if (f >= 2500 && f <= 6000) crisp2500_6000E += e;
    if (f >= 4000) harsh4kE += e;

    if (f >= 300 && f <= 8000) {
      const pSafe = Math.max(1e-24, e);
      const mSafe = Math.sqrt(pSafe);
      logPwrSum += Math.log(pSafe);
      pwr300_8kSum += pSafe;
      logMagSum += Math.log(mSafe);
      magSum += mSafe;
      bins300_8k++;
    }

    if (f >= 200 && f <= 6000) {
      const pSafe = Math.max(1e-24, e);
      logPwr200_6kSum += Math.log(pSafe);
      pwr200_6kSum += pSafe;
      bins200_6k++;
    }

    if (f >= 40 && f <= 8000) {
      const db = 10 * Math.log10(Math.max(1e-24, e));
      db40_8k.push(db);
      if (db > maxDb40_8k) maxDb40_8k = db;
    }
  }

  let flatness300_8k = 0;
  let flatnessPower300_8k = 0;
  if (bins300_8k > 0 && magSum > 1e-18 && pwr300_8kSum > 1e-24) {
    const gmMag = Math.exp(logMagSum / bins300_8k);
    const amMag = magSum / bins300_8k;
    flatness300_8k = Math.max(0, Math.min(1, gmMag / amMag));

    const gmPwr = Math.exp(logPwrSum / bins300_8k);
    const amPwr = pwr300_8kSum / bins300_8k;
    flatnessPower300_8k = Math.max(0, Math.min(1, gmPwr / amPwr));
  }

  let antiSineFlatness200_6k = 0;
  if (bins200_6k > 0 && pwr200_6kSum > 1e-24) {
    const gm200 = Math.exp(logPwr200_6kSum / bins200_6k);
    const am200 = pwr200_6kSum / bins200_6k;
    antiSineFlatness200_6k = Math.max(0, Math.min(1, gm200 / am200));
  }

  let peakToMedianDb = 0;
  if (db40_8k.length > 0) {
    db40_8k.sort((a, b) => a - b);
    const medDb = medianOfSorted(db40_8k);
    peakToMedianDb = Math.max(0, maxDb40_8k - medDb);
  }

  const pct = (val: number) => Number(((val / totalPwr) * 100).toFixed(1));
  return {
    centroidHz: Math.round(weightedFreq / totalPwr),
    rolloff85Hz: Math.round(rolloff85Hz),
    sub20_120Pct: pct(subE),
    subLt150Pct: pct(sub150E),
    warmth120_600Pct: pct(warmthE),
    lowMudLt600Pct: pct(lowMud600E),
    body600_2500Pct: pct(bodyE),
    presence1500_5500Pct: pct(presence1500_5500E),
    air1500_6000Pct: pct(air1500_6000E),
    crisp2500_6000Pct: pct(crisp2500_6000E),
    presenceHarsh2500_6500Pct: pct(presenceE),
    airGt6500Pct: pct(airE),
    harshGt4000Pct: pct(harsh4kE),
    flatness300_8k: Number(flatness300_8k.toFixed(4)),
    flatnessPower300_8k: Number(flatnessPower300_8k.toFixed(4)),
    antiSineFlatness200_6k: Number(antiSineFlatness200_6k.toFixed(4)),
    peakToMedianDb: Number(peakToMedianDb.toFixed(1)),
  };
}

/**
 * Full-clip high-resolution power spectrum for dry tactile clicks, keystrokes, ticks, snaps & toggles.
 * Matches compare-to-ref.py `analyze_click` exactly (zero-padded power-of-2 >= 4096 Hann-windowed full-clip FFT)
 * so a 0.2ms bright attack spike can NEVER disguise a hollow ringing <600 Hz toy-bongo body!
 */
function computeFullClipClickSpectrum(mono: Float32Array, sampleRate: number): FiveBandSpectrum {
  const n = mono.length;
  if (n === 0 || sampleRate <= 0) {
    return computeFiveBandSpectrum(mono, sampleRate, 512, false);
  }

  let nFft = 4096;
  while (nFft < n) nFft <<= 1;
  const half = nFft >> 1;
  const re = new Float64Array(nFft);
  const im = new Float64Array(nFft);
  const denomHann = Math.max(1, n - 1);

  for (let i = 0; i < n; i++) {
    const w = n > 1 ? 0.5 * (1 - Math.cos((2 * Math.PI * i) / denomHann)) : 1;
    re[i] = mono[i] * w;
  }
  fftRadix2(re, im);

  const binHz = sampleRate / nFft;
  const pwr = new Float64Array(half + 1);
  let totalPwr = 0;
  for (let k = 1; k <= half; k++) {
    const f = k * binHz;
    if (f < 20) continue;
    const e = re[k] * re[k] + im[k] * im[k] + 1e-24;
    pwr[k] = e;
    totalPwr += e;
  }

  if (totalPwr <= 1e-18) {
    return computeFiveBandSpectrum(new Float32Array(0), sampleRate, 512, false);
  }

  let weightedFreq = 0;
  let cum = 0;
  let rolloff85Hz = sampleRate / 2;
  let rolloffFound = false;

  let subE = 0;
  let sub150E = 0;
  let warmthE = 0;
  let lowMud600E = 0;
  let bodyE = 0;
  let presence1500_5500E = 0;
  let air1500_6000E = 0;
  let crisp2500_6000E = 0;
  let presenceE = 0;
  let airE = 0;
  let harsh4kE = 0;

  let logMagSum = 0;
  let magSum = 0;
  let logPwrSum = 0;
  let pwr300_8kSum = 0;
  let bins300_8k = 0;

  let logPwr200_6kSum = 0;
  let pwr200_6kSum = 0;
  let bins200_6k = 0;

  const db40_8k: number[] = [];
  let maxDb40_8k = -240;

  for (let k = 1; k <= half; k++) {
    const f = k * binHz;
    if (f < 20) continue;
    const e = pwr[k];
    weightedFreq += f * e;
    cum += e;
    if (!rolloffFound && cum >= 0.85 * totalPwr) {
      rolloff85Hz = f;
      rolloffFound = true;
    }

    if (f < 150) sub150E += e;
    if (f < 600) lowMud600E += e;
    if (f < 120) subE += e;
    else if (f < 600) warmthE += e;
    else if (f < 2500) bodyE += e;
    else if (f < 6500) presenceE += e;
    else airE += e;

    if (f >= 1500 && f <= 5500) presence1500_5500E += e;
    if (f >= 1500 && f <= 6000) air1500_6000E += e;
    if (f >= 2500 && f <= 6000) crisp2500_6000E += e;
    if (f >= 4000) harsh4kE += e;

    if (f >= 300 && f <= 8000) {
      const mSafe = Math.sqrt(e);
      logPwrSum += Math.log(e);
      pwr300_8kSum += e;
      logMagSum += Math.log(mSafe);
      magSum += mSafe;
      bins300_8k++;
    }
    if (f >= 200 && f <= 6000) {
      logPwr200_6kSum += Math.log(e);
      pwr200_6kSum += e;
      bins200_6k++;
    }
    if (f >= 40 && f <= 8000) {
      const db = 10 * Math.log10(e);
      db40_8k.push(db);
      if (db > maxDb40_8k) maxDb40_8k = db;
    }
  }

  const flatness300_8k =
    bins300_8k > 0 && magSum > 1e-18
      ? Math.max(0, Math.min(1, Math.exp(logMagSum / bins300_8k) / (magSum / bins300_8k)))
      : 0;
  const flatnessPower300_8k =
    bins300_8k > 0 && pwr300_8kSum > 1e-24
      ? Math.max(0, Math.min(1, Math.exp(logPwrSum / bins300_8k) / (pwr300_8kSum / bins300_8k)))
      : 0;
  const antiSineFlatness200_6k =
    bins200_6k > 0 && pwr200_6kSum > 1e-24
      ? Math.max(0, Math.min(1, Math.exp(logPwr200_6kSum / bins200_6k) / (pwr200_6kSum / bins200_6k)))
      : 0;

  let peakToMedianDb = 0;
  if (db40_8k.length > 0) {
    db40_8k.sort((a, b) => a - b);
    peakToMedianDb = Math.max(0, maxDb40_8k - medianOfSorted(db40_8k));
  }

  const pct = (val: number) => Number(((val / totalPwr) * 100).toFixed(1));
  return {
    centroidHz: Math.round(weightedFreq / totalPwr),
    rolloff85Hz: Math.round(rolloff85Hz),
    sub20_120Pct: pct(subE),
    subLt150Pct: pct(sub150E),
    warmth120_600Pct: pct(warmthE),
    lowMudLt600Pct: pct(lowMud600E),
    body600_2500Pct: pct(bodyE),
    presence1500_5500Pct: pct(presence1500_5500E),
    air1500_6000Pct: pct(air1500_6000E),
    crisp2500_6000Pct: pct(crisp2500_6000E),
    presenceHarsh2500_6500Pct: pct(presenceE),
    airGt6500Pct: pct(airE),
    harshGt4000Pct: pct(harsh4kE),
    flatness300_8k: Number(flatness300_8k.toFixed(4)),
    flatnessPower300_8k: Number(flatnessPower300_8k.toFixed(4)),
    antiSineFlatness200_6k: Number(antiSineFlatness200_6k.toFixed(4)),
    peakToMedianDb: Number(peakToMedianDb.toFixed(1)),
  };
}

/**
 * Measures tactile transient physics for Keystroke/Click/Tick Realism Gates (matching compare-to-ref.py!):
 * - Tight 1.2ms centered RMS envelope impulse detector (min 6.8ms sep, height >= 0.18, scipy prominence >= 0.07)
 *   so [2.4, 9.8, 18.9] ms multi-bounce modal/comb wobble is NEVER missed!
 * - Attack(10% -> 100%) on high-res 0.5ms centered RMS envelope
 * - -20 dB decay & > -35 dB active tail on 1.5ms RMS envelope (LAST crossing catches comb/reverb tails!)
 */
function computeTransientMetrics(mono: Float32Array, sampleRate: number): TransientPhysicsMetrics {
  const n = mono.length;
  if (n === 0 || sampleRate <= 0) {
    return {
      impulseCount: 0,
      peakTimesMs: [],
      attack10To100Ms: 0,
      decay20DbMs: 0,
      activeTail35DbMs: 0,
      peakEnvMs: 0,
    };
  }

  // Prefix sum of squares for O(N) exact centered sliding RMS (mode="same", matches scipy/numpy convolve!)
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const s = mono[i];
    prefix[i + 1] = prefix[i] + s * s;
  }

  const buildCenteredRmsEnv = (
    winMs: number,
    hopMs: number
  ): { values: Float64Array; timesMs: Float64Array } => {
    const win = Math.max(4, Math.round((sampleRate * winMs) / 1000));
    const halfWin = win >> 1;
    const hop = Math.max(1, Math.round((sampleRate * hopMs) / 1000));
    const count = Math.max(1, Math.floor((n - 1) / hop) + 1);
    const values = new Float64Array(count);
    const timesMs = new Float64Array(count);

    for (let idx = 0; idx < count; idx++) {
      const center = Math.min(n - 1, idx * hop);
      const start = Math.max(0, center - halfWin);
      const end = Math.min(n, start + win);
      const sumSq = prefix[end] - prefix[start];
      // Divide by full window width (zero-padded outside clip, identical to np.convolve(..., mode="same"))
      values[idx] = Math.sqrt(Math.max(0, sumSq / win));
      timesMs[idx] = (center / sampleRate) * 1000;
    }
    return { values, timesMs };
  };

  // 1. High-resolution Attack(10% -> 100%) using 0.5ms centered RMS (0.1ms hop)
  const envFast = buildCenteredRmsEnv(0.5, 0.1);
  let fastPeak = 0;
  let fastPeakIdx = 0;
  for (let i = 0; i < envFast.values.length; i++) {
    if (envFast.values[i] > fastPeak) {
      fastPeak = envFast.values[i];
      fastPeakIdx = i;
    }
  }
  let attack10To100Ms = 0;
  if (fastPeak > 1e-9) {
    const thresh10 = fastPeak * 0.1;
    let idx10 = 0;
    for (let i = fastPeakIdx; i >= 0; i--) {
      if (envFast.values[i] <= thresh10) {
        idx10 = i;
        break;
      }
    }
    attack10To100Ms = Math.max(0, envFast.timesMs[fastPeakIdx] - envFast.timesMs[idx10]);
  }

  // 2. 1.5ms centered RMS envelope for -20 dB decay & > -35 dB active tail (matches compare-to-ref.py!)
  const envDecay = buildCenteredRmsEnv(1.5, 0.2);
  let peakDecay = 0;
  let peakDecayIdx = 0;
  for (let i = 0; i < envDecay.values.length; i++) {
    if (envDecay.values[i] > peakDecay) {
      peakDecay = envDecay.values[i];
      peakDecayIdx = i;
    }
  }
  const peakEnvMs = envDecay.timesMs[peakDecayIdx] ?? 0;
  let decay20DbMs = 0;
  let activeTail35DbMs = 0;
  if (peakDecay > 1e-9) {
    const thresh20Db = peakDecay * 0.1; // -20 dB
    const thresh35Db = peakDecay * Math.pow(10, -35 / 20); // -35 dB (~0.01778)
    let last20Idx = peakDecayIdx;
    let last35Idx = peakDecayIdx;
    for (let i = peakDecayIdx; i < envDecay.values.length; i++) {
      if (envDecay.values[i] >= thresh20Db) last20Idx = i;
      if (envDecay.values[i] >= thresh35Db) last35Idx = i;
    }
    decay20DbMs = Math.max(0, envDecay.timesMs[last20Idx] - peakEnvMs);
    activeTail35DbMs = Math.max(0, envDecay.timesMs[last35Idx] - peakEnvMs);
  }

  // 3. Tight 1.2ms centered RMS Impulse Bounce Detector (0.1ms hop, ZERO blurring, exact scipy find_peaks!)
  //    Catches [2.4, 9.8, 18.9] ms modal/comb bounce wobbles reliably!
  const envImp = buildCenteredRmsEnv(1.2, 0.1);
  let impPeak = 0;
  for (let i = 0; i < envImp.values.length; i++) {
    if (envImp.values[i] > impPeak) impPeak = envImp.values[i];
  }

  let impulseCount = 0;
  const peakTimesMs: number[] = [];

  if (impPeak > 1e-9) {
    const len = envImp.values.length;
    // Pad ends with 0.0 so t=0 impulses are never missed (identical to np.pad(..., (1, 1)))
    const padded = new Float64Array(len + 2);
    for (let i = 0; i < len; i++) {
      padded[i + 1] = envImp.values[i] / impPeak;
    }

    const heightFloor = 0.18;
    const minProminence = 0.07;
    const minDistMs = 6.8;

    // Exact local maxima (including flat plateaus at midpoint) meeting height & topographic prominence
    const candidates: Array<{ padIdx: number; val: number; timeMs: number; prominence: number }> = [];
    let i = 1;
    while (i <= len) {
      if (padded[i] > padded[i - 1]) {
        let ahead = i + 1;
        while (ahead <= len && padded[ahead] === padded[i]) ahead++;
        if (padded[ahead] < padded[i]) {
          const midIdx = (i + ahead - 1) >> 1;
          const h = padded[midIdx];
          if (h >= heightFloor) {
            // Exact scipy topographic prominence: scan left/right until strictly higher peak
            let leftMin = h;
            for (let l = midIdx - 1; l >= 0; l--) {
              if (padded[l] < leftMin) leftMin = padded[l];
              if (padded[l] > h) break;
            }
            let rightMin = h;
            for (let r = midIdx + 1; r < padded.length; r++) {
              if (padded[r] < rightMin) rightMin = padded[r];
              if (padded[r] > h) break;
            }
            const prom = h - Math.max(leftMin, rightMin);
            if (prom >= minProminence) {
              const origIdx = Math.max(0, Math.min(len - 1, midIdx - 1));
              candidates.push({
                padIdx: midIdx,
                val: h,
                timeMs: envImp.timesMs[origIdx],
                prominence: prom,
              });
            }
          }
        }
        i = ahead;
      } else {
        i++;
      }
    }

    // Exact scipy distance resolution: keep tallest peaks first, suppress within ±minDistMs
    candidates.sort((a, b) => b.val - a.val);
    const accepted: Array<{ timeMs: number }> = [];
    for (const cand of candidates) {
      const tooClose = accepted.some((acc) => Math.abs(cand.timeMs - acc.timeMs) < minDistMs);
      if (!tooClose) {
        accepted.push({ timeMs: cand.timeMs });
      }
    }
    accepted.sort((a, b) => a.timeMs - b.timeMs);
    for (const acc of accepted) {
      peakTimesMs.push(Number(acc.timeMs.toFixed(1)));
    }
    impulseCount = Math.max(1, accepted.length);
  }

  return {
    impulseCount,
    peakTimesMs,
    attack10To100Ms: Number(attack10To100Ms.toFixed(2)),
    decay20DbMs: Number(decay20DbMs.toFixed(1)),
    activeTail35DbMs: Number(activeTail35DbMs.toFixed(1)),
    peakEnvMs: Number(peakEnvMs.toFixed(1)),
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
// Pillar 3: Voice-Over Mix Clarity / Speech-Band (300–3400 Hz) SNR Gate
// ============================================================================

/**
 * Simple 2nd-order RBJ biquad cascade implementing a clean 4th-order Butterworth
 * speech-band bandpass (300–3400 Hz) directly in TypeScript.
 */
function bandpassSpeech300To3400(input: Float32Array, sampleRate: number): Float32Array {
  const applyBiquad = (
    src: Float32Array,
    b0: number,
    b1: number,
    b2: number,
    a1: number,
    a2: number
  ): Float32Array => {
    const out = new Float32Array(src.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < src.length; i++) {
      const x0 = src[i];
      const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      out[i] = y0;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
    }
    return out;
  };

  const makeHP = (fc: number, q: number) => {
    const w0 = (2 * Math.PI * fc) / sampleRate;
    const cosW0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    return {
      b0: ((1 + cosW0) / 2) / a0,
      b1: -(1 + cosW0) / a0,
      b2: ((1 + cosW0) / 2) / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha) / a0,
    };
  };

  const makeLP = (fc: number, q: number) => {
    const w0 = (2 * Math.PI * fc) / sampleRate;
    const cosW0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    return {
      b0: ((1 - cosW0) / 2) / a0,
      b1: (1 - cosW0) / a0,
      b2: ((1 - cosW0) / 2) / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha) / a0,
    };
  };

  // 4th-order Butterworth Qs: 0.5412, 1.3066
  const hp1 = makeHP(300, 0.5412);
  const hp2 = makeHP(300, 1.3066);
  const lp1 = makeLP(3400, 0.5412);
  const lp2 = makeLP(3400, 1.3066);

  let sig = applyBiquad(input, hp1.b0, hp1.b1, hp1.b2, hp1.a1, hp1.a2);
  sig = applyBiquad(sig, hp2.b0, hp2.b1, hp2.b2, hp2.a1, hp2.a2);
  sig = applyBiquad(sig, lp1.b0, lp1.b1, lp1.b2, lp1.a1, lp1.a2);
  sig = applyBiquad(sig, lp2.b0, lp2.b1, lp2.b2, lp2.a1, lp2.a2);
  return sig;
}

/**
 * Estimates sample-accurate alignment lag between mixed audio and standalone narration
 * using coarse 10ms envelope correlation followed by FFT fine cross-correlation.
 */
function estimateSampleLag(
  mixBand: Float32Array,
  narrBand: Float32Array,
  sampleRate: number
): { lagSamples: number; correlation: number } {
  const step = Math.max(1, Math.round(sampleRate * 0.01)); // 10ms
  const buildEnv = (x: Float32Array): Float64Array => {
    const len = Math.floor(x.length / step);
    const env = new Float64Array(len);
    for (let i = 0; i < len; i++) {
      let s = 0;
      const base = i * step;
      for (let j = 0; j < step; j++) {
        const v = x[base + j];
        s += v * v;
      }
      env[i] = Math.sqrt(s / step);
    }
    return env;
  };

  const mixEnv = buildEnv(mixBand);
  const narrEnv = buildEnv(narrBand);
  const maxCoarseLag = Math.min(200, Math.floor(Math.min(mixEnv.length, narrEnv.length) * 0.4));

  let bestCoarseLag = 0;
  let bestCoarseScore = -Infinity;
  for (let lag = -maxCoarseLag; lag <= maxCoarseLag; lag++) {
    let dot = 0;
    let m2 = 0;
    let n2 = 0;
    for (let i = 0; i < narrEnv.length; i++) {
      const mi = i + lag;
      if (mi < 0 || mi >= mixEnv.length) continue;
      const a = narrEnv[i];
      const b = mixEnv[mi];
      dot += a * b;
      n2 += a * a;
      m2 += b * b;
    }
    const denom = Math.sqrt(m2 * n2);
    const score = denom > 1e-12 ? dot / denom : 0;
    if (score > bestCoarseScore) {
      bestCoarseScore = score;
      bestCoarseLag = lag;
    }
  }
  const coarseLagSamples = bestCoarseLag * step;

  // Fine sample-accurate FFT cross-correlation around the loudest 1.2s narration window
  const segLen = Math.min(narrBand.length, Math.round(sampleRate * 1.2));
  let bestNarrStart = 0;
  let bestSegEnergy = -1;
  const scanStride = Math.max(1, Math.round(sampleRate * 0.2));
  for (let s = 0; s <= Math.max(0, narrBand.length - segLen); s += scanStride) {
    let e = 0;
    for (let j = 0; j < segLen; j += 4) {
      const v = narrBand[s + j];
      e += v * v;
    }
    if (e > bestSegEnergy) {
      bestSegEnergy = e;
      bestNarrStart = s;
    }
  }

  let fftN = 1;
  while (fftN < segLen * 2) fftN <<= 1;
  fftN = Math.min(131072, Math.max(4096, fftN));
  const useLen = Math.min(segLen, fftN >> 1);

  const reV = new Float64Array(fftN);
  const imV = new Float64Array(fftN);
  const reM = new Float64Array(fftN);
  const imM = new Float64Array(fftN);

  let normV = 0;
  let normM = 0;
  for (let i = 0; i < useLen; i++) {
    const v = narrBand[bestNarrStart + i] ?? 0;
    reV[i] = v;
    normV += v * v;
    const mi = bestNarrStart + coarseLagSamples + i;
    const m = mi >= 0 && mi < mixBand.length ? mixBand[mi] : 0;
    reM[i] = m;
    normM += m * m;
  }

  fftRadix2(reV, imV);
  fftRadix2(reM, imM);

  // Cross-correlation: IFFT(M * conj(V)) -> peak at lag d means mix[i + d] aligns with narr[i]
  const reC = new Float64Array(fftN);
  const imC = new Float64Array(fftN);
  for (let k = 0; k < fftN; k++) {
    reC[k] = reM[k] * reV[k] + imM[k] * imV[k];
    imC[k] = imM[k] * reV[k] - reM[k] * imV[k];
  }
  ifftRadix2(reC, imC);

  const maxFine = Math.min(Math.round(sampleRate * 0.06), (fftN >> 1) - 1); // ±60ms around coarse
  let bestFine = 0;
  let bestPeak = -Infinity;
  for (let d = -maxFine; d <= maxFine; d++) {
    const idx = d >= 0 ? d : fftN + d;
    const val = reC[idx];
    if (val > bestPeak) {
      bestPeak = val;
      bestFine = d;
    }
  }

  const corr = normV > 1e-12 && normM > 1e-12 ? bestPeak / Math.sqrt(normV * normM) : 0;
  return {
    lagSamples: coarseLagSamples + bestFine,
    correlation: Number(Math.max(-1, Math.min(1, corr)).toFixed(3)),
  };
}

function measureVoiceClaritySnr(params: {
  mixMono: Float32Array;
  sampleRate: number;
  narrationPath?: string | null;
  words?: WordToken[];
}): VoiceClarityAudit {
  const { mixMono, sampleRate, narrationPath, words } = params;
  const mixSpeech = bandpassSpeech300To3400(mixMono, sampleRate);

  // Compute pause-contrast SNR (timing-guided if words exist, otherwise blind quantile floor)
  const winSamples = Math.max(1, Math.round(sampleRate * 0.05)); // 50ms windows
  const winCount = Math.floor(mixSpeech.length / winSamples);
  const winPowers: number[] = [];
  const winActivePowers: number[] = [];
  const speechWordPowers: number[] = [];
  const pauseWordPowers: number[] = [];

  const silenceFloorPwr = Math.pow(10, -48 / 10);
  for (let w = 0; w < winCount; w++) {
    const start = w * winSamples;
    let sumSq = 0;
    for (let j = 0; j < winSamples; j++) {
      const s = mixSpeech[start + j];
      sumSq += s * s;
    }
    const pwr = sumSq / winSamples;
    winPowers.push(pwr);
    if (pwr >= silenceFloorPwr) {
      winActivePowers.push(pwr);
    }

    if (words && words.length > 0) {
      const centerMs = ((start + winSamples * 0.5) / sampleRate) * 1000;
      const inWord = words.some((tok) => centerMs >= tok.startMs && centerMs <= tok.endMs);
      const nearWord = words.some((tok) => centerMs >= tok.startMs - 110 && centerMs <= tok.endMs + 110);
      if (inWord && pwr >= silenceFloorPwr) {
        speechWordPowers.push(pwr);
      } else if (!nearWord && pwr >= silenceFloorPwr) {
        pauseWordPowers.push(pwr);
      }
    }
  }

  let pauseContrastSnrDb: number | null = null;
  let pauseMethod: "timing-pause-contrast" | "blind-pause-contrast" = "blind-pause-contrast";
  let activeSpeechPct = 0;

  if (speechWordPowers.length >= 6 && pauseWordPowers.length >= 4) {
    speechWordPowers.sort((a, b) => a - b);
    pauseWordPowers.sort((a, b) => a - b);
    const pSpeechMix = quantileOfSorted(speechWordPowers, 0.65);
    const pBed = quantileOfSorted(pauseWordPowers, 0.35);
    const pVoiceEst = Math.max(1e-12, pSpeechMix - pBed * 0.85);
    pauseContrastSnrDb = Number((10 * Math.log10(pVoiceEst / Math.max(1e-12, pBed))).toFixed(2));
    pauseMethod = "timing-pause-contrast";
    activeSpeechPct = Number(((speechWordPowers.length / Math.max(1, winCount)) * 100).toFixed(1));
  } else if (winActivePowers.length >= 8) {
    const sorted = [...winActivePowers].sort((a, b) => a - b);
    const pSpeechMix = quantileOfSorted(sorted, 0.82);
    const pBed = quantileOfSorted(sorted, 0.16);
    const pVoiceEst = Math.max(1e-12, pSpeechMix - pBed * 0.85);
    pauseContrastSnrDb = Number((10 * Math.log10(pVoiceEst / Math.max(1e-12, pBed))).toFixed(2));
    pauseMethod = "blind-pause-contrast";
    const activeThresh = pBed * 2.5;
    const above = winPowers.filter((p) => p >= activeThresh).length;
    activeSpeechPct = Number(((above / Math.max(1, winCount)) * 100).toFixed(1));
  }

  // Primary Method: Reference Cross-Spectral Coherence (exact even after EQ & loudnorm!)
  if (narrationPath && fs.existsSync(narrationPath)) {
    try {
      const narr = decodePcmStereo(narrationPath, sampleRate);
      const narrSpeech = bandpassSpeech300To3400(narr.mono, sampleRate);
      const { lagSamples, correlation } = estimateSampleLag(mixSpeech, narrSpeech, sampleRate);

      if (correlation >= 0.25) {
        const N = 1024;
        const hop = 512;
        const half = N >> 1;
        const binHz = sampleRate / N;
        const hann = new Float64Array(N);
        for (let k = 0; k < N; k++) {
          hann[k] = 0.5 * (1 - Math.cos((2 * Math.PI * k) / (N - 1)));
        }

        // First find peak narration speech-band frame RMS so we gate strictly on active speech
        const frameCountMax = Math.floor((narrSpeech.length - N) / hop);
        const frameRms = new Float64Array(Math.max(0, frameCountMax));
        let peakNarrRms = 0;
        for (let f = 0; f < frameCountMax; f++) {
          const base = f * hop;
          let e = 0;
          for (let j = 0; j < N; j++) {
            const v = narrSpeech[base + j];
            e += v * v;
          }
          const r = Math.sqrt(e / N);
          frameRms[f] = r;
          if (r > peakNarrRms) peakNarrRms = r;
        }

        const activeGate = peakNarrRms * 0.08; // -22 dB relative to voice peak
        const svv = new Float64Array(half + 1);
        const smm = new Float64Array(half + 1);
        const svmRe = new Float64Array(half + 1);
        const svmIm = new Float64Array(half + 1);

        const reV = new Float64Array(N);
        const imV = new Float64Array(N);
        const reM = new Float64Array(N);
        const imM = new Float64Array(N);

        let activeFrames = 0;
        for (let f = 0; f < frameCountMax; f++) {
          if (frameRms[f] < activeGate) continue;
          const vBase = f * hop;
          const mBase = vBase + lagSamples;
          if (mBase < 0 || mBase + N > mixSpeech.length) continue;

          for (let j = 0; j < N; j++) {
            reV[j] = narrSpeech[vBase + j] * hann[j];
            imV[j] = 0;
            reM[j] = mixSpeech[mBase + j] * hann[j];
            imM[j] = 0;
          }
          fftRadix2(reV, imV);
          fftRadix2(reM, imM);

          for (let k = 1; k <= half; k++) {
            const vr = reV[k];
            const vi = imV[k];
            const mr = reM[k];
            const mi = imM[k];
            svv[k] += vr * vr + vi * vi;
            smm[k] += mr * mr + mi * mi;
            // conj(V) * M
            svmRe[k] += vr * mr + vi * mi;
            svmIm[k] += vr * mi - vi * mr;
          }
          activeFrames++;
        }

        if (activeFrames >= 8) {
          const kEff = Math.max(2, activeFrames * 0.52);
          const bias = 1 / kEff;
          let voicePower = 0;
          let bedPower = 0;

          for (let k = 1; k <= half; k++) {
            const freq = k * binHz;
            if (freq < 300 || freq > 3400) continue;
            const denom = svv[k] * smm[k];
            if (denom <= 1e-24) continue;
            const c2 = (svmRe[k] * svmRe[k] + svmIm[k] * svmIm[k]) / denom;
            const gamma2Raw = Math.max(0, Math.min(1, c2));
            const gamma2 = Math.max(0, Math.min(0.995, (gamma2Raw - bias) / Math.max(1e-6, 1 - bias)));
            voicePower += gamma2 * smm[k];
            bedPower += (1 - gamma2) * smm[k];
          }

          const snrDb = Number(
            (10 * Math.log10((voicePower + 1e-24) / (bedPower + 1e-24))).toFixed(2)
          );
          const speechPct = Number(
            ((activeFrames / Math.max(1, frameCountMax)) * 100).toFixed(1)
          );

          return {
            method: "reference-coherence",
            speechBandHz: [300, 3400],
            voiceSnrDb: snrDb,
            pauseContrastSnrDb,
            alignmentLagMs: Number(((lagSamples / sampleRate) * 1000).toFixed(2)),
            alignmentCorr: correlation,
            activeSpeechPct: speechPct,
            targetRangeDb: [6.0, 10.0],
            redLineFloorDb: 5.5,
            passed: snrDb >= 5.5,
            buried: snrDb < 5.5,
          };
        }
      }
    } catch {
      // Fall through cleanly to pause-contrast method
    }
  }

  const finalSnr = pauseContrastSnrDb ?? 0;
  return {
    method: pauseMethod,
    speechBandHz: [300, 3400],
    voiceSnrDb: finalSnr,
    pauseContrastSnrDb,
    alignmentLagMs: null,
    alignmentCorr: null,
    activeSpeechPct,
    targetRangeDb: [6.0, 10.0],
    redLineFloorDb: 5.5,
    passed: finalSnr >= 5.5,
    buried: finalSnr < 5.5,
  };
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

function probeAudioSoundstage(
  filePath: string,
  options: {
    isNarrated?: boolean;
    narrationPath?: string | null;
    words?: WordToken[];
  } = {}
): AudioSoundstageAudit {
  const { isNarrated = false, narrationPath = null, words } = options;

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
  const spectrum = computeFiveBandSpectrum(mono, sampleRate, 8192, false);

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

  // QA v2 Centered-Narrator Stereo Calibration: ST_COR <= 0.975, Side/Mid >= 0.11
  // (Mono voice at -14 LUFS over wide stereo BGM at -28 LUFS has 25:1 power ratio -> ST_COR ~0.95-0.97, S/M ~0.13-0.17)
  const maxCorrThreshold = isNarrated ? 0.975 : 0.92;
  const minSideMidThreshold = isNarrated ? 0.11 : 0.12;

  const voiceClarity = isNarrated
    ? measureVoiceClaritySnr({
        mixMono: mono,
        sampleRate,
        narrationPath,
        words,
      })
    : null;

  return {
    file: filePath,
    durationSec,
    isNarrated,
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
      monoCollapsed:
        stereo.correlation > maxCorrThreshold || stereo.sideMidRatio < minSideMidThreshold,
      phaseInverted: stereo.correlation < 0,
      maxCorrThreshold,
      minSideMidThreshold,
    },
    spectrum,
    dynamics: {
      quietWindowPct: totalWins > 0 ? Number(((quietWins / totalWins) * 100).toFixed(1)) : 0,
      silenceVacuumCount,
    },
    voiceClarity,
  };
}

// ============================================================================
// Pillar 2: Class-Specific SFX Realism Gates & Vault Integrity Audit
// ============================================================================

function classifySfxRealism(name: string, category: string): SfxRealismClass {
  const lower = name.toLowerCase();

  // 1. Whoosh / Air / Swell
  if (/(whoosh|swell|sweep)/.test(lower)) {
    return "whoosh";
  }

  // 2. Sub / Impact (low-end <120Hz warmth rewarded ONLY here!)
  if (
    category === "impact" ||
    /(^sub-|sub-velvet|sub-drop|drop-sub|sub-thump|^impact-|door-slam)/.test(lower)
  ) {
    return "sub";
  }

  // 3. Keystroke / Click / Tick / Tactile Snap / Toggle
  if (
    /(key-thock|key-type|tick-crown|tick-detent|click-wood|click-glass|^ui-click$|glass-tap|wood-tok|snap-magnetic|mag-snap|toggle-on|toggle-off)/.test(
      lower
    )
  ) {
    return "keystroke";
  }

  // 4. Tonal Chime / Pluck / Bubble
  if (
    /(chime|pluck|marimba|kalimba|bubble|^ui-pop$|^mh-pop|confirm|chord-bloom|shimmer|sparkle)/.test(
      lower
    )
  ) {
    return "tonal";
  }

  return "foley";
}

function resolveVaultDir(explicit?: string, runtimeDir?: string): string | null {
  if (explicit) {
    const resolved = path.resolve(explicit);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      const hasWav = fs.readdirSync(resolved).some((f) => /\.wav$/i.test(f));
      if (hasWav || fs.existsSync(path.join(resolved, "CATALOG.json"))) {
        return resolved;
      }
    }
    return null;
  }

  const candidates: string[] = [];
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

function auditSingleSfxFile(params: {
  fullPath: string;
  cat?: CatalogSoundEntry;
  catalogPresent: boolean;
  vaultApexPath: string | null;
  vaultApexMap: Record<string, number>;
}): VaultFileAudit {
  const { fullPath, cat, catalogPresent, vaultApexPath, vaultApexMap } = params;
  const filename = path.basename(fullPath);
  const name = filename.replace(/\.wav$/i, "");
  const category = cat?.category ?? "unknown";
  const realismClass = classifySfxRealism(name, category);
  const isLegacyCached = cat?.origin === "cached";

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
  const leadingSilenceMs = Number(((firstActive / Math.max(1, wav.sampleRate)) * 1000).toFixed(1));
  const trailingSilenceMs =
    lastActive < wav.mono.length
      ? ((wav.mono.length - 1 - lastActive) / Math.max(1, wav.sampleRate)) * 1000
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
  const measuredApexMs = Number(((bestIdx / Math.max(1, wav.sampleRate)) * 1000).toFixed(1));

  const stereo = computeStereoMetrics(wav.left, wav.right);
  const fakeStereo = wav.channels < 2 || stereo.identicalLR || stereo.sideMidRatio < 0.001;
  // Dry clicks/keystrokes/ticks use true full-clip power spectrum (matches compare-to-ref.py so
  // a 0.2ms bright attack spike can NEVER hide a hollow ringing <600Hz toy-bongo body!).
  const spectrum =
    realismClass === "keystroke"
      ? computeFullClipClickSpectrum(wav.mono, wav.sampleRate)
      : computeFiveBandSpectrum(wav.mono, wav.sampleRate, 512, true);
  const transient = computeTransientMetrics(wav.mono, wav.sampleRate);

  const catalogPeakDb = typeof cat?.peakDb === "number" ? cat.peakDb : null;
  const peakErrDb =
    catalogPeakDb !== null ? Number(Math.abs(peakDb - catalogPeakDb).toFixed(2)) : null;

  const catalogApexMs = typeof cat?.apexMs === "number" ? cat.apexMs : null;
  const cueKey = cat?.cue ?? `vault/${name}`;
  const vaultApexMs =
    catalogPresent && typeof vaultApexMap[cueKey] === "number" ? vaultApexMap[cueKey] : null;
  const catDrift = catalogApexMs !== null ? Math.abs(measuredApexMs - catalogApexMs) : null;
  const tsDrift = vaultApexMs !== null ? Math.abs(measuredApexMs - vaultApexMs) : null;
  const maxDrift =
    catDrift !== null && tsDrift !== null
      ? Math.max(catDrift, tsDrift)
      : (tsDrift ?? catDrift);
  const apexDriftMs = maxDrift !== null ? Number(maxDrift.toFixed(1)) : null;

  const violations: string[] = [];
  const fileWarnings: string[] = [];

  if (catalogPresent && !cat) {
    violations.push("MISSING_CATALOG_ENTRY");
  }
  if (catalogPresent && vaultApexPath && vaultApexMs === null) {
    violations.push("MISSING_VAULT_APEX_ENTRY");
  }
  if (fakeStereo) {
    violations.push("FAKE_STEREO");
  }
  if (stereo.correlation < 0) {
    violations.push(`NEG_STEREO_CORR(${stereo.correlation})`);
  }
  if (peakErrDb !== null && peakErrDb > 1.5) {
    violations.push(`CATALOG_PEAK_DRIFT(${peakErrDb}dB)`);
  }
  if (end2msDb > -45) {
    violations.push(`END_CLICK(${end2msDb}dB)`);
  }
  if (apexDriftMs !== null && apexDriftMs >= 15) {
    violations.push(`APEX_DRIFT(${apexDriftMs}ms)`);
  }
  if (trailingSilencePct > 20) {
    fileWarnings.push(`${name}.wav has ${trailingSilencePct}% dead trailing silence.`);
  }

  // --------------------------------------------------------------------------
  // QA v2 CLASS-SPECIFIC SFX REALISM GATES (replaces broken global >4kHz ban!)
  // --------------------------------------------------------------------------
  let realismPassed = true;

  if (realismClass === "whoosh") {
    const isVelvetDeep = /(velvet-deep|whoosh-deep)/i.test(name);
    const maxSub150Pct = isVelvetDeep ? 40 : 25;
    const minFlatness = isLegacyCached ? 0.045 : 0.55;

    if (spectrum.flatness300_8k < minFlatness) {
      realismPassed = false;
      violations.push(
        `WHOOSH_HONK_FLATNESS(${spectrum.flatness300_8k}<${minFlatness})`
      );
    } else if (isLegacyCached && spectrum.flatness300_8k < 0.55) {
      fileWarnings.push(
        `${name}.wav (legacy cached) flatness ${spectrum.flatness300_8k} < 0.55 modern target (above 0.045 legacy floor).`
      );
    }

    if (spectrum.peakToMedianDb > 35) {
      realismPassed = false;
      violations.push(`WHOOSH_TONAL_HONK(pkProm=${spectrum.peakToMedianDb}dB>35dB)`);
    } else if (spectrum.peakToMedianDb > 26) {
      if (isLegacyCached) {
        fileWarnings.push(
          `${name}.wav (legacy cached) peak-to-median ${spectrum.peakToMedianDb}dB > 26dB target (<= 35dB red line).`
        );
      } else {
        realismPassed = false;
        violations.push(`WHOOSH_RESONANT_PEAK(pkProm=${spectrum.peakToMedianDb}dB>26dB)`);
      }
    }

    if (spectrum.air1500_6000Pct < 3.0) {
      realismPassed = false;
      violations.push(`WHOOSH_MUFFLED_NO_AIR(1.5-6k=${spectrum.air1500_6000Pct}%<3%)`);
    } else if (spectrum.air1500_6000Pct > 38.0) {
      realismPassed = false;
      violations.push(`WHOOSH_HARSH_AIR(1.5-6k=${spectrum.air1500_6000Pct}%>38%)`);
    }

    if (spectrum.subLt150Pct > maxSub150Pct) {
      realismPassed = false;
      violations.push(`WHOOSH_SUB_BOOM(<150Hz=${spectrum.subLt150Pct}%>${maxSub150Pct}%)`);
    }
  } else if (realismClass === "keystroke") {
    const isKey = /(key-thock|key-type)/i.test(name);
    const isShortClass = /(key-thock|key-type|tick-crown|tick-detent)/i.test(name);
    const isToggle = /toggle/i.test(name);
    const maxClipMs = isShortClass ? 80 : 120;
    const minTap600_2500 = isKey ? 38.0 : 30.0;
    const maxImpulses = isToggle ? 2 : 1;

    if (transient.impulseCount < 1 || transient.impulseCount > maxImpulses) {
      realismPassed = false;
      const timesTag =
        transient.peakTimesMs.length > 0 ? `@[${transient.peakTimesMs.join(",")}]ms` : "";
      violations.push(
        `KEYSTROKE_MULTI_IMPULSE(count=${transient.impulseCount}${timesTag},expected=${isToggle ? "1-2" : "1"})`
      );
    }
    if (transient.attack10To100Ms > 4.0) {
      realismPassed = false;
      violations.push(`KEYSTROKE_SLOW_ATTACK(${transient.attack10To100Ms}ms>4.0ms)`);
    }
    if (transient.decay20DbMs > 35.0) {
      realismPassed = false;
      violations.push(`KEYSTROKE_SLOW_DECAY(-20dB=${transient.decay20DbMs}ms>35ms)`);
    }
    if (transient.activeTail35DbMs > 65.0) {
      realismPassed = false;
      violations.push(`KEYSTROKE_WET_TAIL(>-35dB=${transient.activeTail35DbMs}ms>65ms)`);
    }
    if (durMs > maxClipMs) {
      realismPassed = false;
      violations.push(`KEYSTROKE_TOO_LONG(${durMs.toFixed(1)}ms>${maxClipMs}ms)`);
    }
    // Anti-Bongo-Mud & Broadband Realism Gates (full-clip power spectrum, lockstep with compare-to-ref.py!)
    if (spectrum.lowMudLt600Pct > 50.0) {
      realismPassed = false;
      violations.push(`KEYSTROKE_BONGO_MUD(<600Hz=${spectrum.lowMudLt600Pct}%>50%)`);
    }
    if (spectrum.body600_2500Pct < minTap600_2500) {
      realismPassed = false;
      violations.push(
        `KEYSTROKE_WEAK_TAP(600-2.5k=${spectrum.body600_2500Pct}%<${minTap600_2500}%)`
      );
    }
    if (spectrum.crisp2500_6000Pct < 6.0) {
      realismPassed = false;
      violations.push(`KEYSTROKE_NO_CRISP_2.5_6K(2.5-6k=${spectrum.crisp2500_6000Pct}%<6%)`);
    } else if (spectrum.crisp2500_6000Pct > 42.0) {
      realismPassed = false;
      violations.push(`KEYSTROKE_HARSH_METALLIC(2.5-6k=${spectrum.crisp2500_6000Pct}%>42%)`);
    }
    if (spectrum.presence1500_5500Pct < 8.0) {
      realismPassed = false;
      violations.push(
        `KEYSTROKE_MUDDY_NO_CRISP(1.5-5.5k=${spectrum.presence1500_5500Pct}%<8%)`
      );
    } else if (spectrum.presence1500_5500Pct > 48.0) {
      realismPassed = false;
      violations.push(
        `KEYSTROKE_OVERBRIGHT(1.5-5.5k=${spectrum.presence1500_5500Pct}%>48%)`
      );
    }
    if (spectrum.antiSineFlatness200_6k < 0.015) {
      realismPassed = false;
      violations.push(
        `KEYSTROKE_SINE_BOOP(flat200-6k=${spectrum.antiSineFlatness200_6k}<0.015)`
      );
    }
    if (spectrum.airGt6500Pct > 20.0) {
      realismPassed = false;
      violations.push(`KEYSTROKE_PIERCING_HISS(>6.5k=${spectrum.airGt6500Pct}%>20%)`);
    }
  } else if (realismClass === "tonal") {
    if (spectrum.presence1500_5500Pct < 3.0) {
      realismPassed = false;
      violations.push(`TONAL_MUFFLED(1.5-5.5k=${spectrum.presence1500_5500Pct}%<3%)`);
    }
    if (spectrum.airGt6500Pct > 18.0) {
      realismPassed = false;
      violations.push(`TONAL_PIERCING_HISS(>6.5k=${spectrum.airGt6500Pct}%>18%)`);
    }
  } else if (realismClass === "sub") {
    const isDedicatedSub = /(sub-|drop-sub)/i.test(name);
    if (isDedicatedSub && spectrum.sub20_120Pct < 25.0) {
      fileWarnings.push(
        `${name}.wav dedicated sub has low <120Hz foundation (${spectrum.sub20_120Pct}% < 25%).`
      );
    }
    if (!/metal/i.test(name) && spectrum.airGt6500Pct > 20.0) {
      realismPassed = false;
      violations.push(`SUB_HARSH_AIR(>6.5k=${spectrum.airGt6500Pct}%>20%)`);
    }
  }

  return {
    name,
    filePath: fullPath,
    category,
    realismClass,
    isLegacyCached,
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
    transient,
    realismPassed,
    violations,
    warnings: fileWarnings,
  };
}

function summarizeSfxAudits(params: {
  vaultDir: string;
  catalogPresent: boolean;
  vaultApexPath: string | null;
  fileAudits: VaultFileAudit[];
}): VaultIntegrityAudit {
  const { vaultDir, catalogPresent, vaultApexPath, fileAudits } = params;

  let fakeStereoCount = 0;
  let negativeCorrCount = 0;
  let catalogPeakMismatchCount = 0;
  let maxCatalogPeakErrDb = 0;
  let hardEndClickCount = 0;
  let severeEndClickCount = 0;
  let apexDriftFailCount = 0;
  let maxApexDriftMs = 0;

  let whooshCount = 0;
  let whooshFailCount = 0;
  let keystrokeCount = 0;
  let keystrokeFailCount = 0;
  let tonalCount = 0;
  let tonalFailCount = 0;
  let subCount = 0;
  let subWarmthPassCount = 0;

  const warnings: string[] = [];

  for (const f of fileAudits) {
    if (f.fakeStereo) fakeStereoCount++;
    if (f.stereoCorrelation < 0) negativeCorrCount++;
    if (f.peakErrDb !== null) {
      if (f.peakErrDb > 1.5) catalogPeakMismatchCount++;
      if (f.peakErrDb > maxCatalogPeakErrDb) maxCatalogPeakErrDb = f.peakErrDb;
    }
    if (f.end2msDb > -45) {
      hardEndClickCount++;
      if (f.end2msDb > -30) severeEndClickCount++;
    }
    if (f.apexDriftMs !== null) {
      if (f.apexDriftMs >= 15) apexDriftFailCount++;
      if (f.apexDriftMs > maxApexDriftMs) maxApexDriftMs = f.apexDriftMs;
    }

    if (f.realismClass === "whoosh") {
      whooshCount++;
      if (!f.realismPassed) whooshFailCount++;
    } else if (f.realismClass === "keystroke") {
      keystrokeCount++;
      if (!f.realismPassed) keystrokeFailCount++;
    } else if (f.realismClass === "tonal") {
      tonalCount++;
      if (!f.realismPassed) tonalFailCount++;
    } else if (f.realismClass === "sub") {
      subCount++;
      // <120 Hz warmth rewarded ONLY on sub/impact classes!
      if (f.spectrum.sub20_120Pct >= 15.0 && f.realismPassed) subWarmthPassCount++;
    }

    for (const w of f.warnings) warnings.push(w);
  }

  const totalFiles = fileAudits.length;
  const trueStereoCount = totalFiles - fakeStereoCount;
  const fakeStereoRatio = totalFiles > 0 ? Number((fakeStereoCount / totalFiles).toFixed(3)) : 1;

  const redLines: string[] = [];
  let earned = 0;
  let maxPts = 0;

  // 1. True Stereo Coverage (15 pts; >20% fake stereo is a RED LINE)
  maxPts += 15;
  if (fakeStereoRatio <= 0.2) {
    earned += 15;
  } else {
    earned += Math.max(0, Math.round((1 - fakeStereoRatio) * 10));
    redLines.push(
      `VAULT_FAKE_STEREO: ${fakeStereoCount}/${totalFiles} (${(fakeStereoRatio * 100).toFixed(1)}%) WAVs are fake stereo (L===R) > 20% red line.`
    );
  }

  // 2. Zero Phase Inversion (10 pts)
  maxPts += 10;
  if (negativeCorrCount === 0) {
    earned += 10;
  } else {
    redLines.push(
      `VAULT_PHASE_INVERTED: ${negativeCorrCount} WAV(s) have negative stereo correlation (< 0).`
    );
  }

  // 3. Catalog Peak & Apex Sync (15 pts — only counted when CATALOG.json is present)
  if (catalogPresent) {
    maxPts += 15;
    if (catalogPeakMismatchCount === 0 && maxCatalogPeakErrDb <= 1.0) {
      earned += 8;
    } else if (catalogPeakMismatchCount === 0) {
      earned += 6;
    } else {
      earned += Math.max(0, 4 - catalogPeakMismatchCount);
      redLines.push(
        `VAULT_CATALOG_PEAK_DRIFT: ${catalogPeakMismatchCount} WAV(s) deviate > 1.5 dB from CATALOG.json peakDb (max ${maxCatalogPeakErrDb.toFixed(1)} dB).`
      );
    }

    if (apexDriftFailCount === 0) {
      earned += 7;
    } else {
      earned += Math.max(0, 4 - apexDriftFailCount);
      redLines.push(
        `VAULT_APEX_DRIFT: ${apexDriftFailCount} WAV(s) drift >= 15ms from VAULT_APEX_MS/CATALOG (max ${maxApexDriftMs.toFixed(1)}ms).`
      );
    }
  }

  // 4. Zero Hard End-Clicks > -45 dB in final 2ms (15 pts)
  maxPts += 15;
  if (hardEndClickCount === 0) {
    earned += 15;
  } else {
    earned += Math.max(0, 8 - hardEndClickCount * 2);
    redLines.push(
      `VAULT_END_CLICK: ${hardEndClickCount} WAV(s) exceed -45 dB in final 2ms (${severeEndClickCount} severe > -30 dB).`
    );
  }

  // 5. Class-Specific SFX Realism Gates (45 pts total across active classes!)
  if (whooshCount > 0) {
    maxPts += 15;
    if (whooshFailCount === 0) {
      earned += 15;
    } else {
      earned += Math.round(((whooshCount - whooshFailCount) / whooshCount) * 6);
      const offenders = fileAudits
        .filter((f) => f.realismClass === "whoosh" && !f.realismPassed)
        .map((f) => `${f.name}[${f.violations.filter((v) => v.startsWith("WHOOSH_")).join(",")}]`);
      redLines.push(
        `VAULT_WHOOSH_HONK: ${whooshFailCount}/${whooshCount} whoosh/swell cue(s) failed Anti-Honk Realism Gate: ${offenders.join("; ")}`
      );
    }
  }

  if (keystrokeCount > 0) {
    maxPts += 15;
    if (keystrokeFailCount === 0) {
      earned += 15;
    } else {
      earned += Math.round(((keystrokeCount - keystrokeFailCount) / keystrokeCount) * 6);
      const offenders = fileAudits
        .filter((f) => f.realismClass === "keystroke" && !f.realismPassed)
        .slice(0, 6)
        .map((f) => `${f.name}[${f.violations.filter((v) => v.startsWith("KEYSTROKE_")).join(",")}]`);
      redLines.push(
        `VAULT_KEYSTROKE_UNREALISTIC: ${keystrokeFailCount}/${keystrokeCount} keystroke/click/tick cue(s) failed Transient Realism Gate: ${offenders.join("; ")}`
      );
    }
  }

  if (tonalCount > 0) {
    maxPts += 10;
    if (tonalFailCount === 0) {
      earned += 10;
    } else {
      earned += Math.round(((tonalCount - tonalFailCount) / tonalCount) * 4);
      const offenders = fileAudits
        .filter((f) => f.realismClass === "tonal" && !f.realismPassed)
        .slice(0, 6)
        .map((f) => `${f.name}[${f.violations.filter((v) => v.startsWith("TONAL_")).join(",")}]`);
      redLines.push(
        `VAULT_TONAL_DEFECT: ${tonalFailCount}/${tonalCount} tonal chime/pluck/bubble cue(s) failed Realism Gate: ${offenders.join("; ")}`
      );
    }
  }

  if (subCount > 0) {
    maxPts += 5;
    const subRatio = subWarmthPassCount / subCount;
    earned += Math.round(subRatio * 5);
    const subHarsh = fileAudits.filter((f) => f.realismClass === "sub" && !f.realismPassed);
    if (subHarsh.length > 0) {
      redLines.push(
        `VAULT_SUB_DEFECT: ${subHarsh.length}/${subCount} sub/impact cue(s) failed Realism Gate.`
      );
    }
  }

  const normalizedScore = maxPts > 0 ? Math.max(0, Math.min(100, Math.round((earned / maxPts) * 100))) : 0;

  return {
    vaultDir,
    catalogPresent,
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
    whooshCount,
    whooshFailCount,
    keystrokeCount,
    keystrokeFailCount,
    tonalCount,
    tonalFailCount,
    subCount,
    subWarmthPassCount,
    passed: normalizedScore >= PATRICK_MIN_SCORE && redLines.length === 0,
    score: normalizedScore,
    redLines,
    issues: [...redLines],
    warnings,
    files: fileAudits,
  };
}

function auditSfxVault(vaultDir: string, runtimeDir?: string): VaultIntegrityAudit {
  const catalogPath = path.join(vaultDir, "CATALOG.json");
  const catalogPresent = fs.existsSync(catalogPath);
  const catalogMap = new Map<string, CatalogSoundEntry>();

  if (catalogPresent) {
    const catalogRaw = JSON.parse(fs.readFileSync(catalogPath, "utf8")) as {
      sounds?: CatalogSoundEntry[];
    };
    for (const entry of catalogRaw.sounds ?? []) {
      catalogMap.set(entry.name, entry);
    }
  }

  const { path: vaultApexPath, map: vaultApexMap } = catalogPresent
    ? loadVaultApexMap(runtimeDir)
    : { path: null, map: {} };

  const wavFiles = fs
    .readdirSync(vaultDir)
    .filter((f) => /\.wav$/i.test(f))
    .sort();

  const fileAudits: VaultFileAudit[] = wavFiles.map((filename) => {
    const name = filename.replace(/\.wav$/i, "");
    return auditSingleSfxFile({
      fullPath: path.join(vaultDir, filename),
      cat: catalogMap.get(name),
      catalogPresent,
      vaultApexPath,
      vaultApexMap,
    });
  });

  return summarizeSfxAudits({
    vaultDir,
    catalogPresent,
    vaultApexPath,
    fileAudits,
  });
}

function auditSfxTarget(targetPath: string, runtimeDir?: string): VaultIntegrityAudit {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`--audit-sfx target does not exist: ${resolved}`);
  }
  const stat = fs.statSync(resolved);
  if (stat.isDirectory()) {
    return auditSfxVault(resolved, runtimeDir);
  }
  const dir = path.dirname(resolved);
  const catalogPath = path.join(dir, "CATALOG.json");
  const catalogPresent = fs.existsSync(catalogPath);
  let cat: CatalogSoundEntry | undefined;
  if (catalogPresent) {
    const catalogRaw = JSON.parse(fs.readFileSync(catalogPath, "utf8")) as {
      sounds?: CatalogSoundEntry[];
    };
    const baseName = path.basename(resolved).replace(/\.wav$/i, "");
    cat = (catalogRaw.sounds ?? []).find((e) => e.name === baseName);
  }
  const { path: vaultApexPath, map: vaultApexMap } = catalogPresent
    ? loadVaultApexMap(runtimeDir)
    : { path: null, map: {} };

  const single = auditSingleSfxFile({
    fullPath: resolved,
    cat,
    catalogPresent: false, // Single-file test shouldn't fail on missing vaultApex entry
    vaultApexPath,
    vaultApexMap,
  });

  return summarizeSfxAudits({
    vaultDir: dir,
    catalogPresent: false,
    vaultApexPath: null,
    fileAudits: [single],
  });
}

// ============================================================================
// Pillar 4: Visual Color-Cohesion / Anti-Whiplash Gate
// ============================================================================

function measureImageColorStats(
  imagePath: string,
  meta: { label: string; sceneId: string; frame: number }
): FrameColorStats {
  const grid = 64;
  const res = spawnSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      imagePath,
      "-vf",
      `scale=${grid}:${grid}:flags=area`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "-",
    ],
    { maxBuffer: 2 * 1024 * 1024 }
  );

  if (res.status !== 0 || !res.stdout || (res.stdout as Buffer).length < grid * grid * 3) {
    throw new Error(
      `ffmpeg image RGB decode failed for ${imagePath}: ${res.stderr ? res.stderr.toString("utf8") : "short buffer"}`
    );
  }

  const buf = res.stdout as Buffer;
  const totalPixels = grid * grid;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;

  // Border (outer 15% frame perimeter) hue analysis to track background ColorWorld drift
  const borderWidth = Math.max(1, Math.round(grid * 0.15));
  let borderPixels = 0;
  let borderChromPixels = 0;
  let borderSatSum = 0;
  let hueCosSum = 0;
  let hueSinSum = 0;

  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const idx = (y * grid + x) * 3;
      const r = buf[idx];
      const g = buf[idx + 1];
      const b = buf[idx + 2];

      sumR += r;
      sumG += g;
      sumB += b;
      sumLuma += 0.2126 * r + 0.7152 * g + 0.0722 * b;

      const isBorder =
        x < borderWidth || x >= grid - borderWidth || y < borderWidth || y >= grid - borderWidth;
      if (isBorder) {
        borderPixels++;
        const rf = r / 255;
        const gf = g / 255;
        const bf = b / 255;
        const maxC = Math.max(rf, gf, bf);
        const minC = Math.min(rf, gf, bf);
        const delta = maxC - minC;
        const sat = maxC > 1e-6 ? delta / maxC : 0;
        borderSatSum += sat;

        if (sat >= 0.14 && maxC >= 0.12 && delta > 1e-5) {
          borderChromPixels++;
          let hueDeg = 0;
          if (maxC === rf) {
            hueDeg = 60 * (((gf - bf) / delta) % 6);
          } else if (maxC === gf) {
            hueDeg = 60 * ((bf - rf) / delta + 2);
          } else {
            hueDeg = 60 * ((rf - gf) / delta + 4);
          }
          if (hueDeg < 0) hueDeg += 360;
          const rad = (hueDeg * Math.PI) / 180;
          hueCosSum += sat * Math.cos(rad);
          hueSinSum += sat * Math.sin(rad);
        }
      }
    }
  }

  const borderChromaticPct =
    borderPixels > 0 ? Number(((borderChromPixels / borderPixels) * 100).toFixed(1)) : 0;
  let borderHueDeg: number | null = null;
  if (borderChromaticPct >= 12 && (Math.abs(hueCosSum) > 1e-5 || Math.abs(hueSinSum) > 1e-5)) {
    let h = (Math.atan2(hueSinSum, hueCosSum) * 180) / Math.PI;
    if (h < 0) h += 360;
    borderHueDeg = Number(h.toFixed(1));
  }

  return {
    label: meta.label,
    sceneId: meta.sceneId,
    frame: meta.frame,
    path: imagePath,
    meanR: Number((sumR / totalPixels).toFixed(1)),
    meanG: Number((sumG / totalPixels).toFixed(1)),
    meanB: Number((sumB / totalPixels).toFixed(1)),
    meanLuma: Number((sumLuma / totalPixels).toFixed(1)),
    borderHueDeg,
    borderSaturation: Number((borderSatSum / Math.max(1, borderPixels)).toFixed(3)),
    borderChromaticPct,
  };
}

function circularHueDeltaDeg(h1: number | null, h2: number | null): number | null {
  if (h1 === null || h2 === null) return null;
  const diff = Math.abs(h1 - h2) % 360;
  return Number((diff > 180 ? 360 - diff : diff).toFixed(1));
}

function detectIntentionalPolarityConfig(params: {
  projectDir?: string;
  rawTiming?: TimingData | null;
  cliFlag: boolean;
}): { globalAllowed: boolean; allowedScenes: Set<string>; maxGlobalFlips: number } {
  const { projectDir, rawTiming, cliFlag } = params;
  let globalAllowed = cliFlag;
  let maxGlobalFlips = cliFlag ? 99 : 1;
  const allowedScenes = new Set<string>();

  if (rawTiming) {
    const tRec = rawTiming as unknown as Record<string, unknown>;
    if (tRec.intentionalPolarityFlip === true) {
      globalAllowed = true;
    }
    for (const sc of rawTiming.scenes ?? []) {
      const sRec = sc as unknown as Record<string, unknown>;
      if (sRec.intentionalPolarityFlip === true) {
        allowedScenes.add(sc.id);
      }
    }
  }

  if (projectDir) {
    const qaConfigPath = path.join(projectDir, "qa-config.json");
    if (fs.existsSync(qaConfigPath)) {
      try {
        const cfg = JSON.parse(fs.readFileSync(qaConfigPath, "utf8")) as {
          intentionalPolarityFlip?: boolean;
          intentionalPolarityFlipScenes?: string[];
        };
        if (cfg.intentionalPolarityFlip === true) globalAllowed = true;
        for (const id of cfg.intentionalPolarityFlipScenes ?? []) allowedScenes.add(id);
      } catch {
        // Ignore malformed optional qa-config.json
      }
    }

    const videoTsxPath = path.join(projectDir, "Video.tsx");
    if (fs.existsSync(videoTsxPath)) {
      const src = fs.readFileSync(videoTsxPath, "utf8");
      // Strip line/block comments before scanning for intentionalPolarityFlip: true / ={true}
      const noComments = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      if (/intentionalPolarityFlip\s*(?::\s*true|=\s*\{\s*true\s*\})/.test(noComments)) {
        globalAllowed = true;
      }
    }
  }

  return { globalAllowed, allowedScenes, maxGlobalFlips };
}

function collectQaFrameStills(
  qaFramesDir: string,
  exportedFrames?: QaFrameEntry[]
): Array<{ label: string; sceneId: string; frame: number; path: string }> {
  if (exportedFrames && exportedFrames.length > 0) {
    return exportedFrames
      .filter((f) => f.kind === "still" && f.label !== "99-outro-end" && fs.existsSync(f.path))
      .sort((a, b) => a.frame - b.frame || a.label.localeCompare(b.label))
      .map((f) => ({
        label: f.label,
        sceneId: f.sceneId,
        frame: f.frame,
        path: f.path,
      }));
  }

  if (!fs.existsSync(qaFramesDir)) return [];

  const entries = fs
    .readdirSync(qaFramesDir)
    .filter(
      (f) =>
        /\.(jpg|jpeg|png)$/i.test(f) &&
        !f.startsWith("sheet-") &&
        !f.startsWith("bridge-") &&
        !f.startsWith(".tmp-") &&
        !f.startsWith("99-outro-end")
    )
    .sort();

  const parsed: Array<{ label: string; sceneId: string; frame: number; orderKey: string; path: string }> = [];
  for (let i = 0; i < entries.length; i++) {
    const file = entries[i];
    const label = file.replace(/\.(jpg|jpeg|png)$/i, "");
    const m = label.match(/^(\d+)([abc])-(.+)-(early|mid|late)$/i);
    const sceneId = m ? m[3] : label;
    const orderKey = m ? `${m[1].padStart(4, "0")}-${m[2].toLowerCase()}` : `${String(i).padStart(4, "0")}-${label}`;
    parsed.push({
      label,
      sceneId,
      frame: i,
      orderKey,
      path: path.join(qaFramesDir, file),
    });
  }
  parsed.sort((a, b) => a.orderKey.localeCompare(b.orderKey));
  return parsed.map(({ label, sceneId, frame, path: p }) => ({ label, sceneId, frame, path: p }));
}

function extractSampledFramesFromVideo(
  videoPath: string,
  timing?: TimingData | null
): { tempDir: string; stills: Array<{ label: string; sceneId: string; frame: number; path: string }> } {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "harmora-qa-vis-"));
  const stills: Array<{ label: string; sceneId: string; frame: number; path: string }> = [];

  if (timing && timing.scenes.length > 0 && timing.fps > 0) {
    for (let i = 0; i < timing.scenes.length; i++) {
      const s = timing.scenes[i];
      const idxPad = String(i + 1).padStart(2, "0");
      const pts: Array<{ tag: string; sub: string; frame: number }> = [
        { tag: `${idxPad}a-${s.id}-early`, sub: "early", frame: s.startFrame + Math.round(s.durationInFrames * 0.2) },
        { tag: `${idxPad}b-${s.id}-mid`, sub: "mid", frame: s.startFrame + Math.round(s.durationInFrames * 0.5) },
        { tag: `${idxPad}c-${s.id}-late`, sub: "late", frame: s.startFrame + Math.round(s.durationInFrames * 0.8) },
      ];
      for (const pt of pts) {
        const clampedFrame = Math.max(0, Math.min(timing.totalFrames - 1, pt.frame));
        const sec = (clampedFrame / timing.fps).toFixed(3);
        const outPath = path.join(tempDir, `${pt.tag}.jpg`);
        const ff = spawnSync(
          "ffmpeg",
          ["-v", "error", "-ss", sec, "-i", videoPath, "-frames:v", "1", "-q:v", "4", outPath],
          { encoding: "utf8" }
        );
        if (ff.status === 0 && fs.existsSync(outPath)) {
          stills.push({ label: pt.tag, sceneId: s.id, frame: clampedFrame, path: outPath });
        }
      }
    }
    return { tempDir, stills };
  }

  // Fallback: 1 frame every 1.0s directly from video
  const durMs = probeDurationMs(videoPath);
  const durSec = durMs / 1000;
  const stepSec = Math.max(0.5, Math.min(1.0, durSec / 12));
  let idx = 0;
  for (let t = 0.25; t < durSec - 0.1; t += stepSec) {
    idx++;
    const label = `${String(idx).padStart(2, "0")}-t${t.toFixed(1)}s`;
    const outPath = path.join(tempDir, `${label}.jpg`);
    const ff = spawnSync(
      "ffmpeg",
      ["-v", "error", "-ss", t.toFixed(3), "-i", videoPath, "-frames:v", "1", "-q:v", "4", outPath],
      { encoding: "utf8" }
    );
    if (ff.status === 0 && fs.existsSync(outPath)) {
      stills.push({ label, sceneId: `seg-${idx}`, frame: idx, path: outPath });
    }
  }
  return { tempDir, stills };
}

function auditVisualCohesion(params: {
  qaFramesDir?: string;
  exportedFrames?: QaFrameEntry[];
  videoFallbackPath?: string | null;
  projectDir?: string;
  rawTiming?: TimingData | null;
  intentionalPolarityFlipFlag?: boolean;
}): VisualCohesionAudit | null {
  const {
    qaFramesDir,
    exportedFrames,
    videoFallbackPath,
    projectDir,
    rawTiming,
    intentionalPolarityFlipFlag = false,
  } = params;

  let source: "qa-frames" | "video-extract" = "qa-frames";
  let stills = qaFramesDir ? collectQaFrameStills(qaFramesDir, exportedFrames) : [];
  let tempDirToClean: string | null = null;

  if (stills.length < 2 && videoFallbackPath && fs.existsSync(videoFallbackPath)) {
    const extracted = extractSampledFramesFromVideo(videoFallbackPath, rawTiming);
    tempDirToClean = extracted.tempDir;
    stills = extracted.stills;
    source = "video-extract";
  }

  if (stills.length < 2) {
    if (tempDirToClean) fs.rmSync(tempDirToClean, { recursive: true, force: true });
    return null;
  }

  let frameStats: FrameColorStats[];
  try {
    frameStats = stills.map((s) => measureImageColorStats(s.path, s));
  } finally {
    if (tempDirToClean) fs.rmSync(tempDirToClean, { recursive: true, force: true });
  }

  const polarityCfg = detectIntentionalPolarityConfig({
    projectDir,
    rawTiming,
    cliFlag: intentionalPolarityFlipFlag,
  });

  const transitions: VisualTransitionMetric[] = [];
  const evaluatePair = (
    a: FrameColorStats,
    b: FrameColorStats,
    kind: "consecutive" | "scene-mid"
  ): VisualTransitionMetric => {
    const deltaLuma = Number((b.meanLuma - a.meanLuma).toFixed(1));
    const absDeltaLuma = Number(Math.abs(deltaLuma).toFixed(1));
    const dr = b.meanR - a.meanR;
    const dg = b.meanG - a.meanG;
    const db = b.meanB - a.meanB;
    const deltaRgb = Number(Math.sqrt(dr * dr + dg * dg + db * db).toFixed(1));
    const deltaHueDeg = circularHueDeltaDeg(a.borderHueDeg, b.borderHueDeg);

    const rawWhiplash =
      absDeltaLuma > VISUAL_DELTA_LUMA_RED_LINE || deltaRgb > VISUAL_DELTA_RGB_RED_LINE;

    const reasons: string[] = [];
    if (absDeltaLuma > VISUAL_DELTA_LUMA_RED_LINE) {
      reasons.push(`ΔLuma=${deltaLuma > 0 ? "+" : ""}${deltaLuma} (> ${VISUAL_DELTA_LUMA_RED_LINE})`);
    }
    if (deltaRgb > VISUAL_DELTA_RGB_RED_LINE) {
      reasons.push(`ΔRGB=${deltaRgb} (> ${VISUAL_DELTA_RGB_RED_LINE})`);
    }

    return {
      fromLabel: a.label,
      toLabel: b.label,
      fromSceneId: a.sceneId,
      toSceneId: b.sceneId,
      kind,
      deltaLuma,
      absDeltaLuma,
      deltaRgb,
      deltaHueDeg,
      intentionalFlipAllowed: false,
      whiplash: rawWhiplash,
      reason: reasons.length > 0 ? reasons.join(", ") : null,
    };
  };

  // 1. Every consecutive still pair
  for (let i = 0; i < frameStats.length - 1; i++) {
    transitions.push(evaluatePair(frameStats[i], frameStats[i + 1], "consecutive"));
  }

  // 2. Scene-mid to next-scene-mid (catches slow crossfades whose late->early only shows half the jump!)
  const midFrames = frameStats.filter((f) => /-mid$/i.test(f.label));
  const coveredBoundaryKeys = new Set(
    transitions
      .filter((t) => t.whiplash && t.fromSceneId !== t.toSceneId)
      .map((t) => `${t.fromSceneId}->${t.toSceneId}`)
  );
  for (let i = 0; i < midFrames.length - 1; i++) {
    const key = `${midFrames[i].sceneId}->${midFrames[i + 1].sceneId}`;
    if (coveredBoundaryKeys.has(key)) continue;
    const midMetric = evaluatePair(midFrames[i], midFrames[i + 1], "scene-mid");
    if (midMetric.whiplash) {
      transitions.push(midMetric);
      coveredBoundaryKeys.add(key);
    }
  }

  // Apply intentionalPolarityFlip allowance (per-scene or max 1 motivated climax flip globally)
  let acknowledgedPolarityFlips = 0;
  let globalBudgetRemaining = polarityCfg.globalAllowed ? polarityCfg.maxGlobalFlips : 0;

  for (const t of transitions) {
    if (!t.whiplash) continue;
    if (polarityCfg.allowedScenes.has(t.toSceneId) || polarityCfg.allowedScenes.has(t.fromSceneId)) {
      t.intentionalFlipAllowed = true;
      t.whiplash = false;
      acknowledgedPolarityFlips++;
    } else if (globalBudgetRemaining > 0) {
      t.intentionalFlipAllowed = true;
      t.whiplash = false;
      acknowledgedPolarityFlips++;
      globalBudgetRemaining--;
    }
  }

  const whiplashTransitions = transitions.filter((t) => t.whiplash);
  let maxAbsDeltaLuma = 0;
  let maxDeltaRgb = 0;
  let maxHueDriftDeg: number | null = null;
  let hueWarningCount = 0;
  const warnings: string[] = [];

  for (const t of transitions) {
    if (t.absDeltaLuma > maxAbsDeltaLuma) maxAbsDeltaLuma = t.absDeltaLuma;
    if (t.deltaRgb > maxDeltaRgb) maxDeltaRgb = t.deltaRgb;
    if (t.deltaHueDeg !== null) {
      if (maxHueDriftDeg === null || t.deltaHueDeg > maxHueDriftDeg) {
        maxHueDriftDeg = t.deltaHueDeg;
      }
      if (t.deltaHueDeg > VISUAL_HUE_DRIFT_WARN_DEG && !t.intentionalFlipAllowed) {
        hueWarningCount++;
        if (hueWarningCount <= 4) {
          warnings.push(
            `Background hue drift ${t.deltaHueDeg}° (> ±${VISUAL_HUE_DRIFT_WARN_DEG}°) across ${t.fromLabel} -> ${t.toLabel}.`
          );
        }
      }
    }
  }

  const redLines: string[] = [];
  if (whiplashTransitions.length > 0) {
    const details = whiplashTransitions
      .slice(0, 5)
      .map((t) => `${t.fromLabel}->${t.toLabel} (${t.reason})`)
      .join("; ");
    redLines.push(
      `VISUAL_PALETTE_WHIPLASH: ${whiplashTransitions.length} violent palette/polarity jump(s) exceed ΔLuma>${VISUAL_DELTA_LUMA_RED_LINE} or ΔRGB>${VISUAL_DELTA_RGB_RED_LINE}: ${details}`
    );
  }

  return {
    source,
    frameCount: frameStats.length,
    transitionCount: transitions.length,
    maxAbsDeltaLuma: Number(maxAbsDeltaLuma.toFixed(1)),
    maxDeltaRgb: Number(maxDeltaRgb.toFixed(1)),
    maxHueDriftDeg,
    whiplashCount: whiplashTransitions.length,
    acknowledgedPolarityFlips,
    hueWarningCount,
    passed: redLines.length === 0,
    redLines,
    warnings,
    whiplashTransitions,
    frames: frameStats,
  };
}

// ============================================================================
// Pillar 5: 5-Second A/B .mp3 Audition Exporter (--export-audition)
// ============================================================================

function findSmartAuditionStartSec(filePath: string, clipDurSec: number): { startSec: number; totalSec: number } {
  const { mono, sampleRate } = decodePcmStereo(filePath, 24000);
  const totalSec = mono.length / sampleRate;
  if (totalSec <= clipDurSec + 0.15) {
    return { startSec: 0, totalSec };
  }

  // Sliding 5s RMS energy scan (0.5s stride) preferring the energetic core (20%..80% of clip)
  const win = Math.round(clipDurSec * sampleRate);
  const stride = Math.round(0.5 * sampleRate);
  let bestStart = 0;
  let bestScore = -1;

  for (let start = 0; start <= mono.length - win; start += stride) {
    let e = 0;
    for (let j = 0; j < win; j += 8) {
      const s = mono[start + j];
      e += s * s;
    }
    const centerFrac = (start + win * 0.5) / mono.length;
    const centerBias = centerFrac >= 0.2 && centerFrac <= 0.85 ? 1.1 : 1.0;
    const score = e * centerBias;
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
    }
  }
  return {
    startSec: Number((bestStart / sampleRate).toFixed(2)),
    totalSec: Number(totalSec.toFixed(2)),
  };
}

function exportAuditionMp3(params: {
  candidateFile: string;
  outPath: string;
  referenceFile?: string | null;
  explicitStartSec?: number | null;
  clipDurationSec?: number;
}): AuditionExportResult {
  const {
    candidateFile,
    outPath,
    referenceFile = null,
    explicitStartSec = null,
    clipDurationSec = 5.0,
  } = params;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const candScan = findSmartAuditionStartSec(candidateFile, clipDurationSec);
  const actualClipDur = Math.min(clipDurationSec, Math.max(0.5, candScan.totalSec));
  const startSec =
    explicitStartSec !== null
      ? Math.max(0, Math.min(Math.max(0, candScan.totalSec - actualClipDur), explicitStartSec))
      : candScan.startSec;

  const fadeOutStart = Math.max(0, actualClipDur - 0.04).toFixed(3);

  if (referenceFile && fs.existsSync(referenceFile)) {
    const refScan = findSmartAuditionStartSec(referenceFile, actualClipDur);
    const refDur = Math.min(actualClipDur, Math.max(0.5, refScan.totalSec));
    const refStart = refScan.startSec;
    const refFadeOutStart = Math.max(0, refDur - 0.04).toFixed(3);

    const filterComplex =
      `[0:a]atrim=start=${startSec.toFixed(3)}:duration=${actualClipDur.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `aresample=48000,aformat=channel_layouts=stereo,afade=t=in:st=0:d=0.025,afade=t=out:st=${fadeOutStart}:d=0.04[a_cand];` +
      `anullsrc=r=48000:cl=stereo:d=0.40[gap];` +
      `[1:a]atrim=start=${refStart.toFixed(3)}:duration=${refDur.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `aresample=48000,aformat=channel_layouts=stereo,afade=t=in:st=0:d=0.025,afade=t=out:st=${refFadeOutStart}:d=0.04[b_ref];` +
      `[a_cand][gap][b_ref]concat=n=3:v=0:a=1[out]`;

    const ff = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-i",
        candidateFile,
        "-i",
        referenceFile,
        "-filter_complex",
        filterComplex,
        "-map",
        "[out]",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        "-ar",
        "48000",
        "-ac",
        "2",
        outPath,
      ],
      { encoding: "utf8" }
    );
    if (ff.status !== 0) {
      throw new Error(`ffmpeg A/B audition export failed: ${ff.stderr}`);
    }

    const sizeBytes = fs.statSync(outPath).size;
    return {
      mode: "ab",
      path: outPath,
      candidateFile,
      referenceFile,
      startSec,
      clipDurationSec: Number(actualClipDur.toFixed(2)),
      totalDurationSec: Number((actualClipDur + 0.4 + refDur).toFixed(2)),
      sizeBytes,
      withinNativeBudget: sizeBytes < 1024 * 1024,
    };
  }

  // Solo 5-second crisp MP3 audition snippet
  const ff = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-ss",
      startSec.toFixed(3),
      "-t",
      actualClipDur.toFixed(3),
      "-i",
      candidateFile,
      "-vn",
      "-af",
      `aresample=48000,aformat=channel_layouts=stereo,afade=t=in:st=0:d=0.025,afade=t=out:st=${fadeOutStart}:d=0.04`,
      "-c:a",
      "libmp3lame",
      "-b:a",
      "128k",
      "-ar",
      "48000",
      "-ac",
      "2",
      outPath,
    ],
    { encoding: "utf8" }
  );
  if (ff.status !== 0) {
    throw new Error(`ffmpeg 5s audition export failed: ${ff.stderr}`);
  }

  const sizeBytes = fs.statSync(outPath).size;
  return {
    mode: "solo",
    path: outPath,
    candidateFile,
    referenceFile: null,
    startSec,
    clipDurationSec: Number(actualClipDur.toFixed(2)),
    totalDurationSec: Number(actualClipDur.toFixed(2)),
    sizeBytes,
    withinNativeBudget: sizeBytes < 1024 * 1024,
  };
}

// ============================================================================
// Patrick Quality Gate v2 Scorecard (0-100 + Hard Red Lines + Pre-Render Guard)
// ============================================================================

function computePatrickQualityGate(params: {
  mode: "project" | "standalone";
  audioAudit: AudioSoundstageAudit | null;
  vaultAudit: VaultIntegrityAudit | null;
  visualAudit: VisualCohesionAudit | null;
  audioSyncPassed: boolean;
  tscPassed?: boolean;
  isNarrated?: boolean;
}): PatrickQualityGateResult {
  const {
    mode,
    audioAudit,
    vaultAudit,
    visualAudit,
    audioSyncPassed,
    tscPassed = true,
    isNarrated = false,
  } = params;
  const redLines: string[] = [];
  const warnings: string[] = [];

  // --------------------------------------------------------------------------
  // PILLAR 1: CLOSE PRE-RENDER 100/100 LOOPHOLE!
  // In project mode without output.mp4 (audioAudit === null), NEVER return a
  // numeric 0-100 ship score — ALWAYS emit PRE_RENDER_PROVISIONAL + patrickScore: null!
  // --------------------------------------------------------------------------
  if (!audioAudit) {
    if (mode === "project") {
      if (!tscPassed) redLines.push("TSC_FAIL: TypeScript compilation failed.");
      if (!audioSyncPassed) redLines.push("AUDIO_SYNC_FAIL: Narration/BGM timing sync check failed.");
      if (visualAudit) {
        for (const rl of visualAudit.redLines) redLines.push(rl);
        for (const w of visualAudit.warnings) warnings.push(w);
      }
      if (vaultAudit) {
        for (const rl of vaultAudit.redLines) redLines.push(rl);
      }
      warnings.push(
        "PRE_RENDER_PROVISIONAL: No rendered output.mp4 audited yet — patrickScore is null until final render is audited."
      );
      const breakdown: PatrickScoreBreakdown = {
        loudnessMastering: { score: 0, max: 0 },
        stereoSoundstage: { score: 0, max: 0 },
        spectralWarmth: { score: 0, max: 0 },
        dynamicsAndCadence: { score: 0, max: 0 },
      };
      if (visualAudit) {
        breakdown.visualCohesion = {
          score: visualAudit.passed ? (visualAudit.hueWarningCount === 0 ? 12 : 9) : 0,
          max: 12,
        };
      }
      if (vaultAudit) {
        breakdown.vaultIntegrity = { score: vaultAudit.score, max: 100 };
      }
      return {
        gateVersion: "v2",
        status: "PRE_RENDER_PROVISIONAL",
        passed: redLines.length === 0,
        provisional: true,
        finalShipEligible: false,
        minPassingScore: PATRICK_MIN_SCORE,
        patrickScore: null,
        redLines,
        warnings,
        breakdown,
      };
    }

    // Standalone visual-only audit
    if (visualAudit && !vaultAudit) {
      for (const rl of visualAudit.redLines) redLines.push(rl);
      for (const w of visualAudit.warnings) warnings.push(w);
      const visScore = visualAudit.passed ? (visualAudit.hueWarningCount === 0 ? 100 : 88) : 0;
      return {
        gateVersion: "v2",
        status: visualAudit.passed ? "PASS" : "FAIL",
        passed: visualAudit.passed,
        provisional: false,
        finalShipEligible: false,
        minPassingScore: PATRICK_MIN_SCORE,
        patrickScore: visScore,
        redLines,
        warnings,
        breakdown: {
          loudnessMastering: { score: 0, max: 0 },
          stereoSoundstage: { score: 0, max: 0 },
          spectralWarmth: { score: 0, max: 0 },
          dynamicsAndCadence: { score: 0, max: 0 },
          visualCohesion: { score: visScore, max: 100 },
        },
      };
    }

    // Standalone --audit-vault / --audit-sfx mode
    if (vaultAudit) {
      if (visualAudit) {
        for (const rl of visualAudit.redLines) redLines.push(rl);
      }
      for (const rl of vaultAudit.redLines) redLines.push(rl);
      const vaultPassed = vaultAudit.passed && audioSyncPassed && redLines.length === 0;
      return {
        gateVersion: "v2",
        status: vaultPassed ? "VAULT_ONLY_PASS" : "VAULT_ONLY_FAIL",
        passed: vaultPassed,
        provisional: false,
        finalShipEligible: false,
        minPassingScore: PATRICK_MIN_SCORE,
        patrickScore: vaultAudit.score,
        redLines,
        warnings,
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
      gateVersion: "v2",
      status: "FAIL",
      passed: false,
      provisional: false,
      finalShipEligible: false,
      minPassingScore: PATRICK_MIN_SCORE,
      patrickScore: 0,
      redLines: ["NO_AUDIO_OR_VAULT_AUDITED"],
      warnings,
      breakdown: {
        loudnessMastering: { score: 0, max: 20 },
        stereoSoundstage: { score: 0, max: 18 },
        spectralWarmth: { score: 0, max: 18 },
        dynamicsAndCadence: { score: 0, max: 12 },
      },
    };
  }

  // --------------------------------------------------------------------------
  // Full Rendered / Audio Soundstage Gate
  // --------------------------------------------------------------------------
  if (!tscPassed) redLines.push("TSC_FAIL: TypeScript compilation failed.");

  // 1. Loudness & Mastering Headroom (20 pts)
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
    const isShortNarrated = isNarrated && audioAudit.durationSec < 20;
    if (isShortNarrated) {
      if (LRA >= 2.5 && LRA <= 9.5) loudScore += 5;
      else if ((LRA >= 1.1 && LRA < 2.5) || (LRA > 9.5 && LRA <= 12.5)) loudScore += 4;
      else if (LRA < 1.1 && audioAudit.durationSec >= 10) {
        loudScore += 1;
        redLines.push(
          `CRUSHED_DYNAMICS: LRA ${LRA.toFixed(1)} LU < 1.1 LU short-narrated (<20s) minimum breathing threshold.`
        );
      } else {
        loudScore += 2;
      }
    } else {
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
  }

  // 2. Stereo Soundstage & Spatial Width (18 pts — narrated allows ST_COR <= 0.975, Side/Mid >= 0.11; voiceless stays razor-strict!)
  let stereoScore = 0;
  const corr = audioAudit.stereo.correlation;
  const sm = audioAudit.stereo.sideMidRatio;
  const maxCorr = isNarrated ? 0.975 : 0.92;
  const minSm = isNarrated ? 0.11 : 0.12;

  if (corr < 0) {
    redLines.push(`PHASE_INVERTED: Stereo correlation ${corr} < 0 (phase cancellation!).`);
  } else if (isNarrated) {
    if (corr >= 0.3 && corr <= 0.93) stereoScore += 9;
    else if (corr > 0.93 && corr <= 0.975) stereoScore += 7;
    else if (corr < 0.3) stereoScore += 6;
    else {
      redLines.push(
        `DEAD_MONO: Stereo correlation ${corr} > ${maxCorr} narrated red line (dead mono soundstage).`
      );
    }
  } else {
    if (corr >= 0.3 && corr <= 0.85) stereoScore += 9;
    else if (corr > 0.85 && corr <= 0.92) stereoScore += 5;
    else if (corr < 0.3) stereoScore += 6;
    else {
      redLines.push(
        `DEAD_MONO: Stereo correlation ${corr} > ${maxCorr} red line (dead mono soundstage).`
      );
    }
  }

  if (isNarrated) {
    if (sm >= 0.18) stereoScore += 9;
    else if (sm >= 0.11) stereoScore += 7;
    else {
      redLines.push(
        `NARROW_STEREO: Side/Mid ratio ${sm} < ${minSm} narrated red line (insufficient stereo halo).`
      );
    }
  } else {
    if (sm >= 0.25) stereoScore += 9;
    else if (sm >= 0.15) stereoScore += 6;
    else if (sm >= 0.12) stereoScore += 3;
    else {
      redLines.push(
        `NARROW_STEREO: Side/Mid ratio ${sm} < ${minSm} red line (insufficient stereo width).`
      );
    }
  }

  // 3. 5-Band Spectral Warmth & Non-Fatigue (18 pts)
  let specScore = 0;
  const sp = audioAudit.spectrum;
  const lowWarmthPct = sp.sub20_120Pct + sp.warmth120_600Pct;
  const centroidIdeal = isNarrated ? 900 : 650;
  const centroidMid = isNarrated ? 1180 : 800;
  const centroidCeiling = isNarrated ? 1350 : 950;

  if (sp.centroidHz <= centroidIdeal) specScore += 6;
  else if (sp.centroidHz <= centroidMid) specScore += 4;
  else if (sp.centroidHz <= centroidCeiling) specScore += 2;
  else {
    redLines.push(
      `SPECTRAL_BRIGHTNESS_FATIGUE: Spectral centroid ${sp.centroidHz} Hz > ${centroidCeiling} Hz ceiling (tinny/fatiguing).`
    );
  }

  const minSubRedLine = isNarrated ? 4.0 : 15;
  if (isNarrated) {
    if (sp.sub20_120Pct < minSubRedLine) {
      specScore += 1;
      redLines.push(
        `MISSING_SUB_WARMTH: Sub 20-120Hz energy ${sp.sub20_120Pct}% < ${minSubRedLine}% narrated minimum warmth foundation.`
      );
    } else if (sp.sub20_120Pct < 8.0) {
      warnings.push(
        `Sub 20-120Hz energy ${sp.sub20_120Pct}% is in 4-8% narrated warning band (ideal >= 8%; normal for higher-register narration over -28 LUFS BGM).`
      );
      if (lowWarmthPct >= 45) specScore += 5;
      else if (lowWarmthPct >= 35) specScore += 4;
      else specScore += 2;
    } else if (lowWarmthPct >= 50) {
      specScore += 6;
    } else if (lowWarmthPct >= 38) {
      specScore += 4;
    } else {
      specScore += 2;
    }
  } else {
    if (lowWarmthPct >= 60 && sp.sub20_120Pct >= minSubRedLine) specScore += 6;
    else if (lowWarmthPct >= 48 && sp.sub20_120Pct >= minSubRedLine) specScore += 4;
    else {
      specScore += 1;
      if (sp.sub20_120Pct < minSubRedLine) {
        redLines.push(
          `MISSING_SUB_WARMTH: Sub 20-120Hz energy ${sp.sub20_120Pct}% < ${minSubRedLine}% minimum warmth foundation.`
        );
      }
    }
  }

  const harshPresMax = isNarrated ? 20 : 14;
  const harshAirMax = isNarrated ? 8 : 5;
  const harsh4kMax = isNarrated ? 12 : 8;
  const harshPresSoft = isNarrated ? 28 : 22;
  const harsh4kSoft = isNarrated ? 18 : 14;

  if (
    sp.presenceHarsh2500_6500Pct <= harshPresMax &&
    sp.airGt6500Pct <= harshAirMax &&
    sp.harshGt4000Pct <= harsh4kMax
  ) {
    specScore += 6;
  } else if (
    sp.presenceHarsh2500_6500Pct <= harshPresSoft &&
    sp.harshGt4000Pct <= harsh4kSoft
  ) {
    specScore += 3;
  } else {
    redLines.push(
      `SPECTRAL_HARSHNESS: Harshness too high (2.5-6.5kHz=${sp.presenceHarsh2500_6500Pct}%, >4kHz=${sp.harshGt4000Pct}%, Air>6.5kHz=${sp.airGt6500Pct}%).`
    );
  }

  // 4. Pillar 3: Voice-Over Mix Clarity / SNR Gate (12 pts when narrated)
  let voiceScore = 0;
  let voiceMax = 0;
  if (isNarrated && audioAudit.voiceClarity) {
    voiceMax = 12;
    const snr = audioAudit.voiceClarity.voiceSnrDb;
    if (snr < 5.5) {
      voiceScore = 0;
      redLines.push(
        `VOICE_BURIED: Speech-band (300-3400Hz) Voice-to-(BGM+SFX) SNR is +${snr.toFixed(1)} dB (< +5.5 dB red line; target +6.0 to +10.0 dB, method=${audioAudit.voiceClarity.method}).`
      );
    } else if (snr < 6.0) {
      voiceScore = 8;
      warnings.push(
        `Voice SNR +${snr.toFixed(1)} dB is just below ideal +6.0..+10.0 dB pocket.`
      );
    } else if (snr <= 12.5) {
      voiceScore = 12;
    } else {
      voiceScore = 10;
      if (snr > 16.0) {
        warnings.push(
          `Voice SNR +${snr.toFixed(1)} dB is very wide (> +16 dB; check that BGM bed is still subtly audible).`
        );
      }
    }
  }

  // 5. Dynamics, Breathing Room & Motion Cadence (12 pts)
  let dynScore = 0;
  const fps = audioAudit.video?.fps ?? null;
  if (fps === null) {
    dynScore += 6;
  } else if (fps >= 59 || (fps >= 23.5 && fps <= 24.5)) {
    dynScore += 6;
  } else if (fps >= 29.5 && fps <= 30.5) {
    dynScore += 4;
  } else {
    dynScore += 2;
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

  // 6. Pillar 4: Visual Color-Cohesion / Anti-Whiplash Gate (12 pts when visuals audited)
  let visScore = 0;
  let visMax = 0;
  if (visualAudit) {
    visMax = 12;
    for (const rl of visualAudit.redLines) redLines.push(rl);
    for (const w of visualAudit.warnings) warnings.push(w);
    if (visualAudit.passed) {
      visScore = visualAudit.hueWarningCount === 0 ? 12 : 9;
    } else {
      visScore = 0;
    }
  }

  // 7. Vault Integrity (20 pts when vault audited)
  let vaultScore = 0;
  let vaultMax = 0;
  if (vaultAudit) {
    vaultMax = 20;
    vaultScore = Math.round((vaultAudit.score / 100) * 20);
    for (const rl of vaultAudit.redLines) redLines.push(rl);
  }

  const rawEarned = loudScore + stereoScore + specScore + voiceScore + dynScore + visScore + vaultScore;
  const rawMax = 20 + 18 + 18 + voiceMax + 12 + visMax + vaultMax;
  const normalized =
    rawMax > 0 ? Math.max(0, Math.min(100, Math.round((rawEarned / rawMax) * 100))) : 0;

  const passed = normalized >= PATRICK_MIN_SCORE && redLines.length === 0;
  const breakdown: PatrickScoreBreakdown = {
    loudnessMastering: { score: loudScore, max: 20 },
    stereoSoundstage: { score: stereoScore, max: 18 },
    spectralWarmth: { score: specScore, max: 18 },
    ...(voiceMax > 0 ? { voiceClarity: { score: voiceScore, max: voiceMax } } : {}),
    dynamicsAndCadence: { score: dynScore, max: 12 },
    ...(visMax > 0 ? { visualCohesion: { score: visScore, max: visMax } } : {}),
    ...(vaultMax > 0 ? { vaultIntegrity: { score: vaultScore, max: vaultMax } } : {}),
  };

  return {
    gateVersion: "v2",
    status: passed ? "PASS" : "FAIL",
    passed,
    provisional: false,
    finalShipEligible: passed,
    minPassingScore: PATRICK_MIN_SCORE,
    patrickScore: normalized,
    redLines,
    warnings,
    breakdown,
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
// Contact Sheet Stitching + Batch Runner + Logging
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
  const fpsStr = audit.video?.fps
    ? `${audit.video.width}x${audit.video.height}@${audit.video.fps}fps`
    : "audio-only";
  const narrTag = audit.isNarrated ? " [NARRATED]" : "";
  console.log(
    `[harmora:qa] Audio & Soundstage Audit -> ${path.basename(audit.file)} (${fpsStr}, ${audit.durationSec}s)${narrTag}`
  );
  console.log(
    `  Loudness: I=${audit.loudness.integratedLufs ?? "N/A"} LUFS | LRA=${audit.loudness.lraLu ?? "N/A"} LU | TPK=${audit.loudness.truePeakDbtp ?? "N/A"} dBTP | Clipped=${audit.loudness.clippedSamples}`
  );
  console.log(
    `  Stereo:   ST_COR=${audit.stereo.correlation} (max ${audit.stereo.maxCorrThreshold}) | Side/Mid=${audit.stereo.sideMidRatio} (min ${audit.stereo.minSideMidThreshold}) | MonoCollapsed=${audit.stereo.monoCollapsed}`
  );
  console.log(
    `  Spectrum: Centroid=${audit.spectrum.centroidHz}Hz | Sub(20-120)=${audit.spectrum.sub20_120Pct}% | Warm(120-600)=${audit.spectrum.warmth120_600Pct}% | Body(600-2.5k)=${audit.spectrum.body600_2500Pct}% | Pres(2.5-6.5k)=${audit.spectrum.presenceHarsh2500_6500Pct}% | Air(>6.5k)=${audit.spectrum.airGt6500Pct}%`
  );
  console.log(
    `  Dynamics: Quiet(<-35dB)=${audit.dynamics.quietWindowPct}% | SilenceVacuums(>=140ms)=${audit.dynamics.silenceVacuumCount}`
  );
  if (audit.voiceClarity) {
    const vc = audit.voiceClarity;
    const lagNote =
      vc.alignmentLagMs !== null ? ` | lag=${vc.alignmentLagMs}ms (r=${vc.alignmentCorr})` : "";
    console.log(
      `  VoiceSNR: ${vc.voiceSnrDb >= 0 ? "+" : ""}${vc.voiceSnrDb} dB (300-3400Hz, target +6.0..+10.0 dB, floor +5.5 dB, method=${vc.method}${lagNote}) -> ${vc.passed ? "PASS" : "VOICE_BURIED FAIL"}`
    );
  }
}

function logVaultAuditSummary(vault: VaultIntegrityAudit): void {
  console.log(
    `[harmora:qa] SFX Vault Realism Gate v2 -> ${vault.totalFiles} WAVs (${vault.trueStereoCount} true stereo, ${vault.fakeStereoCount} fake stereo, catalog=${vault.catalogPresent})`
  );
  console.log(
    `  Hygiene:  NegCorr=${vault.negativeCorrCount} | PeakDrift(>1.5dB)=${vault.catalogPeakMismatchCount} (max ${vault.maxCatalogPeakErrDb}dB) | EndClicks(>-45dB)=${vault.hardEndClickCount} | ApexDrift(>=15ms)=${vault.apexDriftFailCount} (max ${vault.maxApexDriftMs}ms)`
  );
  console.log(
    `  Realism:  Whoosh=${vault.whooshCount - vault.whooshFailCount}/${vault.whooshCount} | Keystroke/Click=${vault.keystrokeCount - vault.keystrokeFailCount}/${vault.keystrokeCount} | Tonal=${vault.tonalCount - vault.tonalFailCount}/${vault.tonalCount} | SubWarmth=${vault.subWarmthPassCount}/${vault.subCount}`
  );
  const offenders = vault.files.filter((f) => f.violations.length > 0);
  if (offenders.length > 0) {
    console.log(`  Offenders (${offenders.length}/${vault.totalFiles} files with violations):`);
    for (const f of offenders.slice(0, 16)) {
      const detail =
        f.realismClass === "whoosh"
          ? `flat=${f.spectrum.flatness300_8k} pkProm=${f.spectrum.peakToMedianDb}dB air1.5-6k=${f.spectrum.air1500_6000Pct}% <150Hz=${f.spectrum.subLt150Pct}%`
          : f.realismClass === "keystroke"
            ? `dur=${f.durationMs}ms imp=${f.transient.impulseCount}@[${f.transient.peakTimesMs.join(",")}]ms atk=${f.transient.attack10To100Ms}ms d20=${f.transient.decay20DbMs}ms <600=${f.spectrum.lowMudLt600Pct}% tap=${f.spectrum.body600_2500Pct}% crisp2.5-6k=${f.spectrum.crisp2500_6000Pct}% flat200-6k=${f.spectrum.antiSineFlatness200_6k}`
            : `dur=${f.durationMs}ms pres=${f.spectrum.presence1500_5500Pct}% >6.5k=${f.spectrum.airGt6500Pct}%`;
      console.log(`    - ${f.name}.wav [${f.realismClass}]: ${f.violations.join(", ")} | ${detail}`);
    }
    if (offenders.length > 16) {
      console.log(`    ... and ${offenders.length - 16} more.`);
    }
  }
  console.log(`  Vault Score: ${vault.score}/100 (${vault.passed ? "PASS" : "FAIL"})`);
}

function logVisualAuditSummary(vis: VisualCohesionAudit): void {
  console.log(
    `[harmora:qa] Visual Color-Cohesion Gate -> ${vis.frameCount} frames (${vis.source}), ${vis.transitionCount} transitions | max |ΔLuma|=${vis.maxAbsDeltaLuma} (limit ${VISUAL_DELTA_LUMA_RED_LINE}) | max ΔRGB=${vis.maxDeltaRgb} (limit ${VISUAL_DELTA_RGB_RED_LINE}) | max ΔHue=${vis.maxHueDriftDeg ?? "N/A"}°`
  );
  if (vis.acknowledgedPolarityFlips > 0) {
    console.log(
      `  Acknowledged intentional polarity flip(s): ${vis.acknowledgedPolarityFlips}`
    );
  }
  if (vis.whiplashTransitions.length > 0) {
    console.error(`  WHIPLASH VIOLATIONS (${vis.whiplashTransitions.length}):`);
    for (const t of vis.whiplashTransitions.slice(0, 8)) {
      console.error(`    - ${t.fromLabel} -> ${t.toLabel} [${t.kind}]: ${t.reason}`);
    }
  }
}

function logAuditionExport(exp: AuditionExportResult): void {
  const kb = (exp.sizeBytes / 1024).toFixed(1);
  console.log(
    `[harmora:qa] Exported ${exp.mode.toUpperCase()} audition -> ${exp.path} (${kb} KB, ${exp.totalDurationSec}s, start=${exp.startSec}s, budget<1MB=${exp.withinNativeBudget})`
  );
  console.log(
    `  [MANDATORY EAR AUDIT] Listen natively via read_file("${exp.path}") before final sign-off!`
  );
}

function logPatrickGate(gate: PatrickQualityGateResult): void {
  const scoreLabel =
    gate.patrickScore === null
      ? "null (PRE_RENDER_PROVISIONAL — render output.mp4 to unlock final 0-100 Ship Score!)"
      : `${gate.patrickScore}/100 (min ${gate.minPassingScore})`;
  console.log(
    `[harmora:qa] PATRICK QUALITY GATE v2 [${gate.status}]: ${scoreLabel} -> ${gate.passed ? "PASS" : "FAIL"}`
  );
  for (const w of gate.warnings) {
    console.warn(`  [WARN] ${w}`);
  }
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
  const initialCwd = process.cwd();
  const resolveFromInitialCwd = (p: string) =>
    path.isAbsolute(p) ? p : path.resolve(initialCwd, p);

  const { flags } = parseArgs(process.argv.slice(2));
  const runtimeDir = resolveRuntimeDir(getStringFlag(flags, "cache-dir"));
  const audioAuditFileRaw = getStringFlag(flags, "audio-audit") ?? getStringFlag(flags, "audio");
  const audioAuditFileFlag = audioAuditFileRaw ? resolveFromInitialCwd(audioAuditFileRaw) : undefined;
  const auditVaultFlag = hasFlag(flags, "audit-vault");
  const auditSfxRaw = getStringFlag(flags, "audit-sfx");
  const auditSfxFlag = auditSfxRaw ? resolveFromInitialCwd(auditSfxRaw) : undefined;
  const visualAuditRaw = getStringFlag(flags, "visual-audit");
  const visualAuditFlag = visualAuditRaw ? resolveFromInitialCwd(visualAuditRaw) : undefined;
  const vaultDirRaw = getStringFlag(flags, "vault-dir");
  const vaultDirFlag = vaultDirRaw ? resolveFromInitialCwd(vaultDirRaw) : undefined;
  const hasProjectFlag = hasFlag(flags, "project");
  const skipStills = hasFlag(flags, "skip-stills");
  const skipVault = hasFlag(flags, "skip-vault");
  const outReportRaw = getStringFlag(flags, "out");
  const outReportFlag = outReportRaw ? resolveFromInitialCwd(outReportRaw) : undefined;
  const isNarratedFlag = hasFlag(flags, "narrated");
  const narrationRaw = getStringFlag(flags, "narration");
  const narrationFlag = narrationRaw ? resolveFromInitialCwd(narrationRaw) : undefined;
  const intentionalPolarityFlag = hasFlag(flags, "intentional-polarity-flip");

  // 5-second A/B audition exporter flags
  const exportAuditionEnabled = hasFlag(flags, "export-audition");
  const exportAuditionPathRaw = getStringFlag(flags, "export-audition");
  const exportAuditionPathFlag = exportAuditionPathRaw
    ? resolveFromInitialCwd(exportAuditionPathRaw)
    : undefined;
  const refAuditionRaw = getStringFlag(flags, "ref");
  const refAuditionFlag = refAuditionRaw ? resolveFromInitialCwd(refAuditionRaw) : undefined;
  const auditionStartFlag = getStringFlag(flags, "audition-start");
  const auditionDurFlag = getStringFlag(flags, "audition-dur");
  const explicitAuditionStart =
    auditionStartFlag && Number.isFinite(parseFloat(auditionStartFlag))
      ? parseFloat(auditionStartFlag)
      : null;
  const auditionClipDur =
    auditionDurFlag && Number.isFinite(parseFloat(auditionDurFlag)) && parseFloat(auditionDurFlag) > 0
      ? parseFloat(auditionDurFlag)
      : 5.0;

  // --------------------------------------------------------------------------
  // Standalone Mode: --audio-audit / --audit-vault / --audit-sfx / --visual-audit
  // --------------------------------------------------------------------------
  if (
    !hasProjectFlag &&
    (audioAuditFileFlag || auditVaultFlag || auditSfxFlag || visualAuditFlag)
  ) {
    let audioAudit: AudioSoundstageAudit | null = null;
    let vaultAudit: VaultIntegrityAudit | null = null;
    let visualAudit: VisualCohesionAudit | null = null;
    let auditionExport: AuditionExportResult | null = null;

    if (auditSfxFlag) {
      vaultAudit = auditSfxTarget(auditSfxFlag, runtimeDir);
      logVaultAuditSummary(vaultAudit);
    }

    if (audioAuditFileFlag) {
      const targetFile = path.resolve(audioAuditFileFlag);
      if (!fs.existsSync(targetFile)) {
        throw new Error(`--audio-audit target does not exist: ${targetFile}`);
      }

      // Smart SFX Detection: if auditing a short (<3.5s) WAV matching a known SFX class,
      // run Class-Specific SFX Realism Gate so broken whooshes/keystrokes INSTANT-FAIL!
      const ext = path.extname(targetFile).toLowerCase();
      const baseName = path.basename(targetFile, ext);
      const inferredClass = classifySfxRealism(baseName, "unknown");
      let handledAsShortSfx = false;

      if (ext === ".wav" && !isNarratedFlag && inferredClass !== "foley") {
        const durMs = probeDurationMs(targetFile);
        if (durMs <= 3500) {
          vaultAudit = auditSfxTarget(targetFile, runtimeDir);
          logVaultAuditSummary(vaultAudit);
          handledAsShortSfx = true;
        }
      }

      if (!handledAsShortSfx) {
        audioAudit = probeAudioSoundstage(targetFile, {
          isNarrated: isNarratedFlag,
          narrationPath: narrationFlag ? path.resolve(narrationFlag) : null,
        });
        logAudioAuditSummary(audioAudit);
      }

      if (exportAuditionEnabled) {
        const defaultName = `${baseName}-audition-${refAuditionFlag ? "ab" : "5s"}.mp3`;
        const outPath = exportAuditionPathFlag
          ? path.resolve(exportAuditionPathFlag)
          : path.join(path.dirname(targetFile), defaultName);
        auditionExport = exportAuditionMp3({
          candidateFile: targetFile,
          outPath,
          referenceFile: refAuditionFlag ? path.resolve(refAuditionFlag) : null,
          explicitStartSec: explicitAuditionStart,
          clipDurationSec: auditionClipDur,
        });
        logAuditionExport(auditionExport);
      }
    }

    if (auditVaultFlag && !auditSfxFlag) {
      const vaultDir = resolveVaultDir(vaultDirFlag, runtimeDir);
      if (!vaultDir) {
        throw new Error(
          "Could not locate SFX vault directory (CATALOG.json or .wav files). Pass --vault-dir <dir>."
        );
      }
      vaultAudit = auditSfxVault(vaultDir, runtimeDir);
      logVaultAuditSummary(vaultAudit);
    }

    if (visualAuditFlag) {
      const visTarget = path.resolve(visualAuditFlag);
      if (!fs.existsSync(visTarget)) {
        throw new Error(`--visual-audit target does not exist: ${visTarget}`);
      }
      const stat = fs.statSync(visTarget);
      if (stat.isDirectory()) {
        const maybeQaFrames = path.join(visTarget, "qa-frames");
        const qaFramesDir = fs.existsSync(maybeQaFrames) ? maybeQaFrames : visTarget;
        const maybeTiming = path.join(visTarget, "timing.json");
        const parsedTiming = fs.existsSync(maybeTiming)
          ? (JSON.parse(fs.readFileSync(maybeTiming, "utf8")) as TimingData)
          : null;
        const maybeMp4 = path.join(visTarget, "output.mp4");
        visualAudit = auditVisualCohesion({
          qaFramesDir,
          videoFallbackPath: fs.existsSync(maybeMp4) ? maybeMp4 : null,
          projectDir: fs.existsSync(maybeTiming) ? visTarget : undefined,
          rawTiming: parsedTiming,
          intentionalPolarityFlipFlag: intentionalPolarityFlag,
        });
      } else {
        visualAudit = auditVisualCohesion({
          videoFallbackPath: visTarget,
          intentionalPolarityFlipFlag: intentionalPolarityFlag,
        });
      }
      if (visualAudit) {
        logVisualAuditSummary(visualAudit);
      } else {
        console.warn(`[harmora:qa] Visual audit found < 2 frames in ${visTarget}.`);
      }
    }

    const patrickGate = computePatrickQualityGate({
      mode: "standalone",
      audioAudit,
      vaultAudit,
      visualAudit,
      audioSyncPassed: true,
      isNarrated: isNarratedFlag,
    });
    logPatrickGate(patrickGate);

    const standaloneReport = {
      gateVersion: "v2",
      status: patrickGate.status,
      passed: patrickGate.passed,
      provisional: patrickGate.provisional,
      finalShipEligible: patrickGate.finalShipEligible,
      patrickScore: patrickGate.patrickScore,
      redLines: patrickGate.redLines,
      patrickGate,
      audioAudit,
      visualAudit,
      vaultAudit,
      auditionExport,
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
  const narrationPath = narrationFlag
    ? path.resolve(narrationFlag)
    : path.join(projectDir, "narration.mp3");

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

  // 2. Audio & timing sync check
  const isSilent = rawTiming.provider === "silent";
  const isNarrated = isNarratedFlag || !isSilent;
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
    warnings.push(
      `Video duration ${(actualDurationMs / 1000).toFixed(1)}s is shorter than ${(minDurMs / 1000).toFixed(0)}s.`
    );
  } else if (actualDurationMs > 90_000) {
    warnings.push(`Video duration ${(actualDurationMs / 1000).toFixed(1)}s exceeds 90s.`);
  }

  // 2b. Per-SFX Loudness Balance Audit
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
    audioAudit = probeAudioSoundstage(audioAuditTarget, {
      isNarrated,
      narrationPath: fs.existsSync(narrationPath) ? narrationPath : null,
      words: rawTiming.words,
    });
    logAudioAuditSummary(audioAudit);
  } else {
    console.log(
      "[harmora:qa] No rendered output.mp4 found yet — PRE_RENDER_PROVISIONAL mode (patrickScore=null until output.mp4 exists!)."
    );
  }

  // 2d. SFX Vault Realism & Integrity Audit
  const vaultDir = skipVault ? null : resolveVaultDir(vaultDirFlag, runtimeDir);
  let vaultAudit: VaultIntegrityAudit | null = null;
  if (vaultDir) {
    vaultAudit = auditSfxVault(vaultDir, runtimeDir);
    logVaultAuditSummary(vaultAudit);
  } else if (auditVaultFlag) {
    throw new Error("Requested --audit-vault, but could not locate SFX vault directory.");
  }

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

  // 4. Pillar 4: Visual Color-Cohesion / Anti-Whiplash Gate (scans freshly rendered OR existing qa-frames/ OR output.mp4!)
  const visualAudit = auditVisualCohesion({
    qaFramesDir,
    exportedFrames: exportedFrames.length > 0 ? exportedFrames : undefined,
    videoFallbackPath: audioAuditTarget,
    projectDir,
    rawTiming,
    intentionalPolarityFlipFlag: intentionalPolarityFlag,
  });
  if (visualAudit) {
    logVisualAuditSummary(visualAudit);
  }

  // 5. Pillar 5: Optional 5-Second A/B .mp3 Audition Export (--export-audition)
  let auditionExport: AuditionExportResult | null = null;
  if (exportAuditionEnabled) {
    const auditionSource =
      audioAuditTarget && fs.existsSync(audioAuditTarget)
        ? audioAuditTarget
        : !isSilent && fs.existsSync(narrationPath)
          ? narrationPath
          : bgmInfo.files[0] ?? null;
    if (!auditionSource) {
      throw new Error(
        "Requested --export-audition, but no output.mp4, narration.mp3, or BGM file exists in project."
      );
    }
    const defaultName = refAuditionFlag ? "qa-audition-ab.mp3" : "qa-audition-5s.mp3";
    const outPath = exportAuditionPathFlag
      ? path.resolve(exportAuditionPathFlag)
      : path.join(projectDir, defaultName);
    auditionExport = exportAuditionMp3({
      candidateFile: auditionSource,
      outPath,
      referenceFile: refAuditionFlag ? path.resolve(refAuditionFlag) : null,
      explicitStartSec: explicitAuditionStart,
      clipDurationSec: auditionClipDur,
    });
    logAuditionExport(auditionExport);
  }

  // 6. Final Patrick Quality Gate v2 Evaluation (runs AFTER visual & audio & vault checks!)
  const patrickGate = computePatrickQualityGate({
    mode: "project",
    audioAudit,
    vaultAudit,
    visualAudit,
    audioSyncPassed,
    tscPassed,
    isNarrated,
  });
  logPatrickGate(patrickGate);

  const totalMs = Date.now() - tStart;
  const passed = tscPassed && audioSyncPassed && patrickGate.passed;

  const report = {
    gateVersion: "v2",
    status: patrickGate.status,
    passed,
    provisional: patrickGate.provisional,
    finalShipEligible: patrickGate.finalShipEligible,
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
    visualAudit: visualAudit
      ? {
          ...visualAudit,
          frames: visualAudit.frames.map(({ label, sceneId, frame, meanLuma, meanR, meanG, meanB, borderHueDeg }) => ({
            label,
            sceneId,
            frame,
            meanLuma,
            meanR,
            meanG,
            meanB,
            borderHueDeg,
          })),
        }
      : null,
    vaultAudit: vaultAudit
      ? {
          ...vaultAudit,
          violatingFiles: vaultAudit.files.filter((f) => f.violations.length > 0),
          files: undefined,
        }
      : null,
    auditionExport,
    sheets: exportedSheets,
    frames: exportedFrames,
  };

  const reportPath = outReportFlag ? path.resolve(outReportFlag) : path.join(projectDir, "qa-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`[harmora:qa] Complete in ${(totalMs / 1000).toFixed(2)}s -> ${reportPath}`);

  if (!passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[harmora:qa] Error:", err);
  process.exit(1);
});

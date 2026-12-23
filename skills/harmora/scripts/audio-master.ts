import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface LoudnormMeasurements {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

export interface Ebur128Report {
  integratedLufs: number | null;
  lraLu: number | null;
  truePeakDbtp: number | null;
  meanDb: number | null;
  maxDb: number | null;
}

export interface MasterOptions {
  /** Target integrated loudness in LUFS (default: -14.0 for IG Reels / TikTok / YouTube). */
  targetLufs?: number;
  /** True Peak ceiling in dBTP (default: -1.4 dBTP so post-AAC true peak stays strictly <= -1.0 dBTP). */
  truePeakDb?: number;
  /** Target loudness range in LU (default: 8.0 for crisp punchy mobile dynamics). */
  lra?: number;
  /** Optional path to standalone narration audio to enable Hybrid Voiced Mode (vocal pocket + warm broadcast balance). */
  narrationPath?: string;
  /** Optional path to standalone BGM audio (for multi-bus stem mastering). */
  bgmPath?: string;
  /** Output audio bitrate (default: 256k AAC @ 48kHz). */
  audioBitrate?: string;
}

/** Hard broadcast cap on narrated Side-channel trim (prevents blind +16.5 dB BGM/SFX explosion!). */
export const MAX_VOICED_SIDE_BOOST_DB = 3.5;
const MAX_VOICED_SIDE_GAIN = Math.pow(10, MAX_VOICED_SIDE_BOOST_DB / 20); // ~1.4962x
const MAX_VOICELESS_SIDE_GAIN = Math.pow(10, 2.0 / 20); // ~1.2589x

/** Target BGM loudness window under -14.0 LUFS narration (-13..-16 dB effortless clarity during speech). */
export const VOICED_BGM_MIN_LUFS = -30.0;
export const VOICED_BGM_DEFAULT_LUFS = -28.0;
export const VOICED_BGM_MAX_LUFS = -27.0;

const SR = 48000;

// ============================================================================
// Pure-TypeScript Deadlock-Free 4th-Order Linkwitz-Riley (LR4) Vocal-Pocket DSP
// Eliminates FFmpeg libavfilter `acrossover + sidechaincompress + amix` cyclic deadlocks!
// ============================================================================

interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function designButterworth2(type: "lowpass" | "highpass", cutoffHz: number, sr: number): BiquadCoeffs {
  const w0 = (2 * Math.PI * cutoffHz) / sr;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / Math.SQRT2; // Q = 1/sqrt(2) Butterworth 2nd-order
  const a0 = 1 + alpha;
  if (type === "lowpass") {
    const b1 = 1 - cosW0;
    const b0 = b1 * 0.5;
    return {
      b0: b0 / a0,
      b1: b1 / a0,
      b2: b0 / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha) / a0,
    };
  }
  const b1 = -(1 + cosW0);
  const b0 = (1 + cosW0) * 0.5;
  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b0 / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function biquadFilterPass(src: Float32Array, c: BiquadCoeffs, reverse = false): Float32Array {
  const n = src.length;
  const out = new Float32Array(n);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  if (!reverse) {
    for (let i = 0; i < n; i++) {
      const x0 = src[i];
      const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      out[i] = y0;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
    }
  } else {
    for (let i = n - 1; i >= 0; i--) {
      const x0 = src[i];
      const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      out[i] = y0;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
    }
  }
  return out;
}

/** Zero-phase 4th-order Linkwitz-Riley (LR4 = forward + backward 2nd-order Butterworth). */
function zeroPhaseLR4(src: Float32Array, type: "lowpass" | "highpass", cutoffHz: number, sr: number): Float32Array {
  const c = designButterworth2(type, cutoffHz, sr);
  const fwd = biquadFilterPass(src, c, false);
  return biquadFilterPass(fwd, c, true);
}

/** Smooth speech-band (180-3600 Hz) envelope follower carving exact `maxDuckDb` (-4.5 dB) during speech. */
function computeSpeechPocketGain(
  voiceMono: Float32Array,
  sr: number,
  maxDuckDb = 4.5,
  thresholdDb = -22.5,
  attackMs = 14,
  releaseMs = 200
): Float32Array {
  const n = voiceMono.length;
  const hp = biquadFilterPass(voiceMono, designButterworth2("highpass", 180, sr), false);
  const bp = biquadFilterPass(hp, designButterworth2("lowpass", 3600, sr), false);

  const hop = Math.max(16, Math.round(0.005 * sr)); // 5ms blocks
  const numBlocks = Math.max(1, Math.ceil(n / hop));
  const blkGain = new Float32Array(numBlocks);

  const dtMs = (hop / sr) * 1000;
  const aAtt = Math.exp(-dtMs / Math.max(1, attackMs));
  const aRel = Math.exp(-dtMs / Math.max(1, releaseMs));

  let env = 0;
  for (let b = 0; b < numBlocks; b++) {
    const s0 = b * hop;
    const s1 = Math.min(n, s0 + hop);
    let sumSq = 0;
    for (let i = s0; i < s1; i++) sumSq += bp[i] * bp[i];
    const rms = Math.sqrt(sumSq / Math.max(1, s1 - s0) + 1e-14);
    env = rms > env ? aAtt * env + (1 - aAtt) * rms : aRel * env + (1 - aRel) * rms;
    const envDb = 20 * Math.log10(Math.max(env, 1e-7));
    const excess = Math.max(0, envDb - thresholdDb);
    const grDb = Math.min(maxDuckDb, excess * 0.56);
    blkGain[b] = Math.pow(10, -grDb / 20);
  }

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const pos = i / hop;
    const b0 = Math.min(numBlocks - 1, Math.floor(pos));
    const b1 = Math.min(numBlocks - 1, b0 + 1);
    const frac = pos - b0;
    out[i] = blkGain[b0] * (1 - frac) + blkGain[b1] * frac;
  }
  return out;
}

/** Applies exact phase-flat 4th-order Linkwitz-Riley 240-3400Hz vocal pocket to a mono channel. */
function applyLR4VocalPocketMono(sig: Float32Array, pocketGain: Float32Array, sr: number): Float32Array {
  const n = sig.length;
  const lo = zeroPhaseLR4(sig, "lowpass", 240, sr);
  const hi = zeroPhaseLR4(sig, "highpass", 3400, sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const mid = sig[i] - lo[i] - hi[i];
    const g = i < pocketGain.length ? pocketGain[i] : 1.0;
    out[i] = lo[i] + mid * g + hi[i];
  }
  return out;
}

function decodeStereoPcm48k(filePath: string): { left: Float32Array; right: Float32Array } {
  const res = spawnSync(
    "ffmpeg",
    ["-v", "error", "-i", filePath, "-vn", "-ar", String(SR), "-ac", "2", "-f", "f32le", "pipe:1"],
    { maxBuffer: 512 * 1024 * 1024 }
  );
  if (res.status !== 0 || !res.stdout) {
    throw new Error(`decodeStereoPcm48k failed for ${filePath}: ${res.stderr?.toString("utf8") ?? ""}`);
  }
  const buf = res.stdout as Buffer;
  const frames = Math.floor(buf.length / 8);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = buf.readFloatLE(i * 8);
    right[i] = buf.readFloatLE(i * 8 + 4);
  }
  return { left, right };
}

function writeStereoWav16(outPath: string, left: Float32Array, right: Float32Array, sr = SR): void {
  const n = Math.min(left.length, right.length);
  const dataBytes = n * 4;
  const buf = Buffer.allocUnsafe(44 + dataBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let i = 0; i < n; i++) {
    const l = Math.max(-0.98, Math.min(0.98, left[i]));
    const r = Math.max(-0.98, Math.min(0.98, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), off);
    buf.writeInt16LE(Math.round(r * 32767), off + 2);
    off += 4;
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);
}

/**
 * Measures EBU R128 Integrated LUFS, Loudness Range (LRA), Inter-Sample True Peak (dBTP),
 * and sample RMS/peak on any audio or video file using FFmpeg.
 */
export function measureAudioTelemetry(filePath: string): Ebur128Report {
  const res = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", filePath, "-vn", "-af", "ebur128=peak=true,volumedetect", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
  const stderr = res.stderr ?? "";

  const iMatches = [...stderr.matchAll(/Integrated loudness:\s*\r?\n\s*I:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*LUFS/gi)];
  const lraMatches = [...stderr.matchAll(/Loudness range:\s*\r?\n\s*LRA:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*LU/gi)];
  const tpkMatches = [...stderr.matchAll(/True peak:\s*\r?\n\s*Peak:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dBFS/gi)];
  const meanM = stderr.match(/mean_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/i);
  const maxM = stderr.match(/max_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/i);

  return {
    integratedLufs: iMatches.length > 0 ? parseFloat(iMatches[iMatches.length - 1][1]) : null,
    lraLu: lraMatches.length > 0 ? parseFloat(lraMatches[lraMatches.length - 1][1]) : null,
    truePeakDbtp: tpkMatches.length > 0 ? parseFloat(tpkMatches[tpkMatches.length - 1][1]) : null,
    meanDb: meanM ? parseFloat(meanM[1]) : null,
    maxDb: maxM ? parseFloat(maxM[1]) : null,
  };
}

/**
 * Single-stream deadlock-free studio master-bus conditioning chain (used on voiceless renders and
 * post-LR4 voiced WAVs — ZERO acrossover, ZERO sidechaincompress, ZERO multi-branch amix!).
 */
function buildSingleStreamGlueFilter(voicedMode: boolean, sideGainOverride?: number): string {
  const rawSideGain = sideGainOverride ?? (voicedMode ? 1.0 : 1.06);
  const maxAllowed = voicedMode ? MAX_VOICED_SIDE_GAIN : MAX_VOICELESS_SIDE_GAIN;
  const sideGain = Math.max(0.7, Math.min(maxAllowed, rawSideGain));

  const eqChain = voicedMode
    ? [
        "highpass=f=28:poles=2",
        "equalizer=f=95:t=q:w=0.85:g=0.9",
        "equalizer=f=340:t=q:w=1.1:g=-0.9",
        "equalizer=f=3800:t=q:w=1.2:g=-0.6",
        "acompressor=threshold=-17dB:ratio=1.40:attack=24:release=190:knee=5:makeup=1.0",
      ].join(",")
    : [
        "highpass=f=28:poles=2",
        "equalizer=f=90:t=q:w=0.85:g=0.8",
        "equalizer=f=310:t=q:w=1.1:g=-0.8",
        "equalizer=f=3400:t=q:w=1.4:g=-0.5",
        "acompressor=threshold=-16dB:ratio=1.55:attack=24:release=185:knee=4:makeup=1.0",
      ].join(",");

  if (voicedMode) {
    // Voiced M/S mono-bass + <= +3.5 dB Side trim + LR4 vocal pocket are already applied in zero-deadlock DSP!
    return `aresample=48000:resampler=soxr:precision=28,aformat=sample_fmts=fltp:channel_layouts=stereo,${eqChain}`;
  }

  return (
    `aresample=48000:resampler=soxr:precision=28,aformat=sample_fmts=fltp:channel_layouts=stereo,` +
    `stereotools=mlev=1.0:slev=${sideGain.toFixed(3)},${eqChain}`
  );
}

/**
 * Parses Pass 1 EBU R128 loudnorm JSON measurements so Pass 2 executes in pure `linear=true` mode
 * (ZERO dynamic AGC pumping, 100% preserves silence vacuums & musical dynamics!).
 */
function parseLoudnormJson(stderr: string): LoudnormMeasurements | null {
  const start = stderr.lastIndexOf("{");
  const end = stderr.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(stderr.slice(start, end + 1)) as Partial<LoudnormMeasurements>;
    if (
      typeof parsed.input_i === "string" &&
      typeof parsed.input_tp === "string" &&
      typeof parsed.input_lra === "string" &&
      typeof parsed.input_thresh === "string" &&
      typeof parsed.target_offset === "string" &&
      Number.isFinite(parseFloat(parsed.input_i))
    ) {
      return parsed as LoudnormMeasurements;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Applies studio 2-pass linear -14 LUFS / -1.0 dBTP mastering to a rendered MP4 video file
 * (stream-copying H.264 video with ZERO re-encode loss and encoding clean 48kHz 256k AAC ONCE).
 *
 * Hybrid Voiced Mode (`narrationPath` present):
 *  - Executes 100% deadlock-free pure-TS M/S conditioning (<135 Hz pure mono bass, Side trim
 *    HARD-CAPPED <= +3.5 dB) + zero-phase 4th-order Linkwitz-Riley 240-3400Hz vocal-pocket
 *    carving (-4.5 dB during speech) on the Side channel!
 */
export function applyStudioMaster(filePath: string, options: MasterOptions = {}): Ebur128Report {
  const targetLufs = options.targetLufs ?? -14.0;
  const truePeakDb = options.truePeakDb ?? -1.4;
  const lra = options.lra ?? 8.0;
  const audioBitrate = options.audioBitrate ?? "256k";

  const hasNarration = Boolean(options.narrationPath && fs.existsSync(options.narrationPath));
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath) || ".mp4";
  const base = path.basename(filePath, ext);
  const tmpPath = path.join(dir, `.${base}.master-tmp${ext}`);
  const tmpPreWav = path.join(dir, `.${base}.voiced-pre.wav`);

  let audioSrcPath = filePath;

  try {
    if (hasNarration && options.narrationPath) {
      const mainPcm = decodeStereoPcm48k(filePath);
      const narrPcm = decodeStereoPcm48k(options.narrationPath);
      const n = mainPcm.left.length;

      // Construct exact-length narration mono key (zero-padded if narration is shorter than video!)
      const vMono = new Float32Array(n);
      const copyN = Math.min(n, narrPcm.left.length);
      for (let i = 0; i < copyN; i++) {
        vMono[i] = 0.5 * (narrPcm.left[i] + narrPcm.right[i]);
      }

      const mid = new Float32Array(n);
      const sideRaw = new Float32Array(n);
      let midSq = 0;
      for (let i = 0; i < n; i++) {
        mid[i] = 0.5 * (mainPcm.left[i] + mainPcm.right[i]);
        sideRaw[i] = 0.5 * (mainPcm.left[i] - mainPcm.right[i]);
        midSq += mid[i] * mid[i];
      }

      // 1. Lock <135 Hz Side to zero (100% pure mono bass, phase-untouched center voice!)
      const sideHi = zeroPhaseLR4(sideRaw, "highpass", 135, SR);
      let sideSq = 0;
      for (let i = 0; i < n; i++) sideSq += sideHi[i] * sideHi[i];

      const midDb = 10 * Math.log10(midSq / Math.max(1, n) + 1e-14);
      const sideDb = 10 * Math.log10(sideSq / Math.max(1, n) + 1e-14);
      let sideBoostDb = 0;
      if (sideDb > -65) {
        const desiredSideDb = midDb - 11.5;
        sideBoostDb = Math.max(0, Math.min(MAX_VOICED_SIDE_BOOST_DB, desiredSideDb - sideDb));
      }
      const sideGain = Math.pow(10, sideBoostDb / 20);

      // 2. Zero-phase 4th-order Linkwitz-Riley 240-3400Hz -4.5 dB vocal pocket on Side channel!
      const pocketGain = computeSpeechPocketGain(vMono, SR, 4.5);
      const sidePocketed = applyLR4VocalPocketMono(sideHi, pocketGain, SR);

      const outL = new Float32Array(n);
      const outR = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const s = sidePocketed[i] * sideGain;
        outL[i] = mid[i] + s;
        outR[i] = mid[i] - s;
      }

      writeStereoWav16(tmpPreWav, outL, outR, SR);
      audioSrcPath = tmpPreWav;
    }

    const condChain = buildSingleStreamGlueFilter(hasNarration);

    // PASS 1: Single-input loudnorm scan (100% deadlock-free!)
    const p1 = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-i",
        audioSrcPath,
        "-vn",
        "-af",
        `${condChain},loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}:print_format=json`,
        "-f",
        "null",
        "-",
      ],
      { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
    );
    if (p1.status !== 0) {
      throw new Error(`Studio Master Pass 1 failed:\n${p1.stderr}`);
    }

    const measured = parseLoudnormJson(p1.stderr ?? "");
    const pass2Loudnorm = measured
      ? `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`
      : `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}`;

    // PASS 2: Stream-copy video from filePath + single-stream linear loudnorm audio from audioSrcPath!
    const audioInputArgs = audioSrcPath === filePath ? [] : ["-i", audioSrcPath];
    const audioMap = audioSrcPath === filePath ? "0:a:0" : "1:a:0";

    const p2 = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-i",
        filePath,
        ...audioInputArgs,
        "-map",
        "0:v:0",
        "-map",
        audioMap,
        "-c:v",
        "copy",
        "-af",
        `${condChain},${pass2Loudnorm},alimiter=limit=0.851:attack=2:release=45:level=disabled`,
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "aac",
        "-b:a",
        audioBitrate,
        "-movflags",
        "+faststart",
        tmpPath,
      ],
      { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
    );

    if (p2.status !== 0 || !fs.existsSync(tmpPath)) {
      fs.rmSync(tmpPath, { force: true });
      throw new Error(`Studio Master Pass 2 failed:\n${p2.stderr}`);
    }

    fs.renameSync(tmpPath, filePath);
    return measureAudioTelemetry(filePath);
  } finally {
    fs.rmSync(tmpPreWav, { force: true });
  }
}

/**
 * Standalone multi-bus stem mixer (narration + sfxBus + bgm -> calibrated -14.0 LUFS voice vs
 * -27..-30 LUFS BGM + pure-TS zero-phase 4th-order Linkwitz-Riley 240-3400Hz -4.5 dB vocal pocket
 * on the separate BGM bus + <= +3.0 dB Side cap + single-input 2-pass linear -14 LUFS / -1.4 dBTP WAV).
 * 100% immune to FFmpeg `acrossover + sidechaincompress + amix` deadlocks!
 */
export function masterSeparateBusesToWav(
  inputs: { bgmPath: string; narrationPath?: string; sfxBusPath?: string },
  outWavPath: string,
  options: {
    targetLufs?: number;
    truePeakDb?: number;
    lra?: number;
    bgmDb?: number;
    /** Target BGM integrated LUFS under narration (clamped to -30..-27 LUFS; default -28.0 LUFS). */
    bgmTargetLufs?: number;
    /** Optional SFX bus gain trim in dB. */
    sfxDb?: number;
  } = {}
): Ebur128Report {
  const targetLufs = options.targetLufs ?? -14.0;
  const truePeakDb = options.truePeakDb ?? -1.4;
  const lra = options.lra ?? 8.0;

  const hasNarration = Boolean(inputs.narrationPath && fs.existsSync(inputs.narrationPath));
  const hasSfx = Boolean(inputs.sfxBusPath && fs.existsSync(inputs.sfxBusPath));

  const bgmPcm = decodeStereoPcm48k(inputs.bgmPath);
  const voicePcm = hasNarration ? decodeStereoPcm48k(inputs.narrationPath!) : null;
  const sfxPcm = hasSfx ? decodeStereoPcm48k(inputs.sfxBusPath!) : null;

  const n = Math.max(
    bgmPcm.left.length,
    voicePcm ? voicePcm.left.length : 0,
    sfxPcm ? sfxPcm.left.length : 0
  );

  // Calibrate exact Voice (-14.0 LUFS) vs BGM (-27..-30 LUFS, -13..-16 dB clarity gap) via EBU R128
  let voiceTrimDb = 0.0;
  let bgmTrimDb = options.bgmDb ?? (hasNarration ? -14.0 : 0.0);

  if (hasNarration) {
    const voiceTel = measureAudioTelemetry(inputs.narrationPath!);
    const bgmTel = measureAudioTelemetry(inputs.bgmPath);
    if (voiceTel.integratedLufs !== null && Number.isFinite(voiceTel.integratedLufs)) {
      voiceTrimDb = Math.max(-18.0, Math.min(18.0, targetLufs - voiceTel.integratedLufs));
    }
    if (options.bgmDb === undefined) {
      const clampedBgmTarget = Math.max(
        VOICED_BGM_MIN_LUFS,
        Math.min(VOICED_BGM_MAX_LUFS, options.bgmTargetLufs ?? VOICED_BGM_DEFAULT_LUFS)
      );
      if (bgmTel.integratedLufs !== null && Number.isFinite(bgmTel.integratedLufs)) {
        // Compensate ~+1.2 dB for the -4.5 dB speech-band vocal pocket so integrated BGM lands right on target!
        bgmTrimDb = Math.max(-36.0, Math.min(12.0, clampedBgmTarget + 1.2 - bgmTel.integratedLufs));
      } else {
        bgmTrimDb = clampedBgmTarget - targetLufs;
      }
    }
  }

  const bgmGainLin = Math.pow(10, bgmTrimDb / 20);
  const voiceGainLin = Math.pow(10, voiceTrimDb / 20);
  const sfxGainLin = Math.pow(10, (options.sfxDb ?? (hasNarration ? -4.5 : 0.0)) / 20);

  // Prepare exact-length BGM channels
  let bgmL = new Float32Array(n);
  let bgmR = new Float32Array(n);
  const bgmLen = Math.max(1, bgmPcm.left.length);
  for (let i = 0; i < n; i++) {
    bgmL[i] = bgmPcm.left[i % bgmLen] * bgmGainLin;
    bgmR[i] = bgmPcm.right[i % bgmLen] * bgmGainLin;
  }

  // Exact zero-phase 4th-order Linkwitz-Riley 240-3400Hz -4.5 dB vocal pocket on separate BGM bus!
  const voiceL = new Float32Array(n);
  const voiceR = new Float32Array(n);
  if (voicePcm) {
    const vMono = new Float32Array(n);
    const vLen = Math.min(n, voicePcm.left.length);
    for (let i = 0; i < vLen; i++) {
      voiceL[i] = voicePcm.left[i] * voiceGainLin;
      voiceR[i] = voicePcm.right[i] * voiceGainLin;
      vMono[i] = 0.5 * (voiceL[i] + voiceR[i]);
    }
    const pocketGain = computeSpeechPocketGain(vMono, SR, 4.5);
    bgmL.set(applyLR4VocalPocketMono(bgmL, pocketGain, SR));
    bgmR.set(applyLR4VocalPocketMono(bgmR, pocketGain, SR));
  }

  // Gentle transient BGM ducking around heavy SFX hits if sfxBus is present
  const sfxL = new Float32Array(n);
  const sfxR = new Float32Array(n);
  if (sfxPcm) {
    const sMono = new Float32Array(n);
    const sLen = Math.min(n, sfxPcm.left.length);
    for (let i = 0; i < sLen; i++) {
      sfxL[i] = sfxPcm.left[i] * sfxGainLin;
      sfxR[i] = sfxPcm.right[i] * sfxGainLin;
      sMono[i] = 0.5 * (sfxL[i] + sfxR[i]);
    }
    const sfxDuck = computeSpeechPocketGain(sMono, SR, 3.0, -24.0, 6, 165);
    for (let i = 0; i < n; i++) {
      bgmL[i] *= sfxDuck[i];
      bgmR[i] *= sfxDuck[i];
    }
  }

  // Sum all buses + <135 Hz pure mono-bass + <= +3.0 dB Side cap!
  const mid = new Float32Array(n);
  const sideRaw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const l = bgmL[i] + voiceL[i] + sfxL[i];
    const r = bgmR[i] + voiceR[i] + sfxR[i];
    mid[i] = 0.5 * (l + r);
    sideRaw[i] = 0.5 * (l - r);
  }
  const sideHi = zeroPhaseLR4(sideRaw, "highpass", 135, SR);
  const sideGain = hasNarration ? Math.pow(10, 3.0 / 20) : 1.06; // +3.0 dB <= +3.5 dB hard cap!

  const outL = new Float32Array(n);
  const outR = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = sideHi[i] * sideGain;
    outL[i] = mid[i] + s;
    outR[i] = mid[i] - s;
  }

  fs.mkdirSync(path.dirname(outWavPath), { recursive: true });
  const preWav = `${outWavPath}.pre-ln.wav`;
  writeStereoWav16(preWav, outL, outR, SR);

  try {
    const condChain = buildSingleStreamGlueFilter(hasNarration);
    const p1 = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-i",
        preWav,
        "-af",
        `${condChain},loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}:print_format=json`,
        "-f",
        "null",
        "-",
      ],
      { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
    );
    if (p1.status !== 0) {
      throw new Error(`Multi-bus stem master Pass 1 failed:\n${p1.stderr}`);
    }
    const measured = parseLoudnormJson(p1.stderr ?? "");
    const ln = measured
      ? `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`
      : `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}`;

    const p2 = spawnSync(
      "ffmpeg",
      [
        "-y",
        "-hide_banner",
        "-i",
        preWav,
        "-af",
        `${condChain},${ln},alimiter=limit=0.851:attack=2:release=45:level=disabled`,
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "pcm_s16le",
        outWavPath,
      ],
      { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
    );
    if (p2.status !== 0 || !fs.existsSync(outWavPath)) {
      throw new Error(`Multi-bus stem master Pass 2 failed:\n${p2.stderr}`);
    }
    return measureAudioTelemetry(outWavPath);
  } finally {
    fs.rmSync(preWav, { force: true });
  }
}

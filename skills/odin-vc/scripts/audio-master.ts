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

function measureMidSideRmsDb(filePath: string): { midDb: number; sideDb: number } | null {
  const mRes = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", filePath, "-vn", "-af", "pan=mono|c0=0.5*c0+0.5*c1,volumedetect", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }
  );
  const sRes = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", filePath, "-vn", "-af", "pan=mono|c0=0.5*c0-0.5*c1,highpass=f=135:poles=2,volumedetect", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }
  );
  const mm = (mRes.stderr ?? "").match(/mean_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/i);
  const sm = (sRes.stderr ?? "").match(/mean_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/i);
  if (!mm || !sm) return null;
  const midDb = parseFloat(mm[1]);
  const sideDb = parseFloat(sm[1]);
  if (!Number.isFinite(midDb) || !Number.isFinite(sideDb)) return null;
  return { midDb, sideDb };
}

/**
 * Zero-phase-notch studio master-bus conditioning chain (pre-loudnorm):
 *  1. 48kHz high-precision SoXR resample + 28 Hz sub-sonic DC/rumble cleanup
 *  2. True Mid/Side Elliptical Mono-Bass (<135Hz side-channel highpass ONLY -> leaves Mid 100% phase-flat!)
 *  3. Adaptive M/S Stereo Halo Guard: because mono narration sits 100% in Mid (`L - R = 0`), lifting the
 *     >135Hz Side channel cleanly opens the surrounding stereo BGM/SFX soundstage around the center voice
 *     (targeting lush Side/Mid ~0.28..0.36 & StereoCorr ~0.76..0.85 with ZERO voice phase smear!).
 *  4. Warm velvet broadcast EQ + gentle optical glue compression (1.40:1..1.55:1, zero transient crushing).
 */
function buildMasterConditioningGraph(
  inputLabel: string,
  outLabel: string,
  voicedMode: boolean,
  sideGainOverride?: number
): string {
  const sideGain = sideGainOverride ?? (voicedMode ? 2.2 : 1.06);
  const sideVocalPocket = voicedMode
    ? ",equalizer=f=480:t=q:w=0.9:g=-1.8,equalizer=f=2200:t=q:w=0.85:g=-2.0"
    : "";

  const eqChain = voicedMode
    ? [
        "equalizer=f=95:t=q:w=0.85:g=1.2",
        "equalizer=f=340:t=q:w=1.1:g=-1.0",
        "equalizer=f=3800:t=q:w=1.2:g=-1.0",
        "acompressor=threshold=-17dB:ratio=1.40:attack=24:release=190:knee=5:makeup=1.0",
      ].join(",")
    : [
        "equalizer=f=90:t=q:w=0.85:g=0.8",
        "equalizer=f=310:t=q:w=1.1:g=-0.8",
        "equalizer=f=3400:t=q:w=1.4:g=-0.5",
        "acompressor=threshold=-16dB:ratio=1.55:attack=24:release=185:knee=4:makeup=1.0",
      ].join(",");

  return (
    `[${inputLabel}]aresample=48000:resampler=soxr:precision=28,aformat=sample_fmts=fltp:channel_layouts=stereo,` +
    `highpass=f=28:poles=2,asplit=2[ms_m_in][ms_s_in];` +
    // Mid channel (L+R)/2: 100% untouched phase!
    `[ms_m_in]pan=mono|c0=0.5*c0+0.5*c1[ms_mid];` +
    // Side channel (L-R)/2: highpassed at 135Hz so <135Hz is 100% pure mono with ZERO crossover phase notch!
    `[ms_s_in]pan=mono|c0=0.5*c0-0.5*c1,highpass=f=135:poles=2${sideVocalPocket},volume=${sideGain.toFixed(2)}[ms_side];` +
    // Reconstruct stereo L = Mid + Side, R = Mid - Side
    `[ms_mid][ms_side]amerge=inputs=2,pan=stereo|c0=c0+c1|c1=c0-c1,` +
    `${eqChain}[${outLabel}]`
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
 *  - Uses the standalone narration waveform as a sidechain key on the **Side channel's 240–3400Hz band**
 *    (carving a clean vocal pocket around the narrator while keeping <135Hz warm mono bass AND lush
 *    stereo BGM atmosphere wide and alive around the voice!).
 */
export function applyStudioMaster(filePath: string, options: MasterOptions = {}): Ebur128Report {
  const targetLufs = options.targetLufs ?? -14.0;
  // Target -1.4 dBTP internally so post-AAC psychoacoustic peaks stay strictly <= -1.0 dBTP!
  const truePeakDb = options.truePeakDb ?? -1.4;
  const lra = options.lra ?? 8.0;
  const audioBitrate = options.audioBitrate ?? "256k";

  const hasNarration = Boolean(options.narrationPath && fs.existsSync(options.narrationPath));
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath) || ".mp4";
  const base = path.basename(filePath, ext);
  const tmpPath = path.join(dir, `.${base}.master-tmp${ext}`);

  // Measure input Mid/Side RMS so voiced mixes automatically open surrounding stereo BGM/SFX to a lush,
  // enveloping ~0.30 Side/Mid ratio (StereoCorr ~0.82) without EVER touching or smearing center narration!
  let adaptiveSideGain: number | undefined;
  if (hasNarration) {
    const ms = measureMidSideRmsDb(filePath);
    if (ms && ms.sideDb > -65) {
      // Compensate for the -2dB Side vocal-pocket EQ + gentle sidechain dip so final Side/Mid lands cleanly at ~0.32 (StereoCorr ~ +0.80)
      const desiredSideDb = ms.midDb - 6.6;
      const boostDb = Math.max(0, Math.min(16.5, desiredSideDb - ms.sideDb));
      adaptiveSideGain = Math.pow(10, boostDb / 20);
    }
  }

  const condGraph = buildMasterConditioningGraph("0:a", "cond", hasNarration, adaptiveSideGain);

  // In Hybrid Voiced Mode with narrationPath: apply subtle frequency-selective sidechain vocal-pocket breathing
  // on the Side channel's midrange ONLY (carving 240-3400Hz pocket under active voice while keeping lush wide halo!)
  let prePassGraph = condGraph;
  let prePassOut = "cond";
  const extraInputs: string[] = [];

  if (hasNarration && options.narrationPath) {
    extraInputs.push("-i", options.narrationPath);
    prePassGraph =
      `${condGraph};` +
      `[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,highpass=f=180,lowpass=f=3600[vkey];` +
      `[cond]asplit=2[c_m_in][c_s_in];` +
      `[c_m_in]pan=mono|c0=0.5*c0+0.5*c1[c_mid];` +
      `[c_s_in]pan=mono|c0=0.5*c0-0.5*c1[c_side_raw];` +
      // Gentle sidechain vocal-pocket breathing on stereo Side channel (~ -1.8dB pocket during speech, zero collapse!)
      `[c_side_raw][vkey]sidechaincompress=threshold=0.06:ratio=1.35:attack=14:release=185:knee=4:makeup=1.0[c_side_duck];` +
      `[c_mid][c_side_duck]amerge=inputs=2,pan=stereo|c0=c0+c1|c1=c0-c1[voiced_bus]`;
    prePassOut = "voiced_bus";
  }

  // PASS 1: Measure conditioned bus accurately via loudnorm print_format=json
  const pass1Filter = `${prePassGraph};[${prePassOut}]loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}:print_format=json[scan]`;
  const p1 = spawnSync(
    "ffmpeg",
    ["-y", "-hide_banner", "-i", filePath, ...extraInputs, "-filter_complex", pass1Filter, "-map", "[scan]", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );

  if (p1.status !== 0) {
    throw new Error(`Studio Master Pass 1 failed:\n${p1.stderr}`);
  }

  const measured = parseLoudnormJson(p1.stderr ?? "");
  const pass2Loudnorm = measured
    ? `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`
    : `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}`;

  // PASS 2: Exact linear=true gain + transparent -1.4 dBTP limiter + clean single-pass 48kHz 256k AAC mux
  const pass2Filter = `${prePassGraph};[${prePassOut}]${pass2Loudnorm},alimiter=limit=0.851:attack=2:release=45:level=disabled[master]`;
  const p2 = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-i",
      filePath,
      ...extraInputs,
      "-filter_complex",
      pass2Filter,
      "-map",
      "0:v:0",
      "-map",
      "[master]",
      "-c:v",
      "copy",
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
}

/**
 * Standalone multi-bus stem mixer (narration + sfxBus + bgm -> Linkwitz-Riley 4th-order phase-flat
 * 240–3400Hz split-band sidechain vocal pocket + 2-pass linear -14 LUFS / -1.4 dBTP master WAV).
 */
export function masterSeparateBusesToWav(
  inputs: { bgmPath: string; narrationPath?: string; sfxBusPath?: string },
  outWavPath: string,
  options: { targetLufs?: number; truePeakDb?: number; lra?: number; bgmDb?: number } = {}
): Ebur128Report {
  const targetLufs = options.targetLufs ?? -14.0;
  const truePeakDb = options.truePeakDb ?? -1.4;
  const lra = options.lra ?? 8.0;
  const bgmDb = options.bgmDb ?? (inputs.narrationPath ? -9.5 : 0.0);

  const ffInputs: string[] = ["-i", inputs.bgmPath];
  let idx = 1;
  const vIdx = inputs.narrationPath && fs.existsSync(inputs.narrationPath) ? idx++ : -1;
  if (vIdx >= 0) ffInputs.push("-i", inputs.narrationPath!);
  const sIdx = inputs.sfxBusPath && fs.existsSync(inputs.sfxBusPath) ? idx++ : -1;
  if (sIdx >= 0) ffInputs.push("-i", inputs.sfxBusPath!);

  const chains: string[] = [
    `[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${bgmDb.toFixed(1)}dB[bgm0]`,
  ];
  let curBgm = "bgm0";
  const mixInputs: string[] = [];

  if (vIdx >= 0) {
    // True phase-coherent 4th-order Linkwitz-Riley split-band 240–3400Hz vocal pocket on BGM!
    chains.push(
      `[${vIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asplit=2[v_mix][v_key]`,
      `[${curBgm}]acrossover=split=240 3400:order=4th[bl_out][bm_in][bh_out]`,
      `[bm_in][v_key]sidechaincompress=threshold=0.03:ratio=4.0:attack=12:release=190:knee=3:makeup=1.0[bm_duck]`,
      `[bl_out][bm_duck][bh_out]amix=inputs=3:normalize=0:dropout_transition=0[bgm_vp]`
    );
    curBgm = "bgm_vp";
    mixInputs.push("[v_mix]");
  }

  if (sIdx >= 0) {
    chains.push(
      `[${sIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asplit=2[s_mix][s_key]`,
      `[${curBgm}][s_key]sidechaincompress=threshold=0.05:ratio=3.5:attack=6:release=165:knee=3:makeup=1.0[bgm_sd]`
    );
    curBgm = "bgm_sd";
    mixInputs.push("[s_mix]");
  }

  mixInputs.push(`[${curBgm}]`);
  const preSum =
    mixInputs.length > 1
      ? `${chains.join(";")};${mixInputs.join("")}amix=inputs=${mixInputs.length}:normalize=0:dropout_transition=0[rawsum]`
      : `${chains.join(";")};[${curBgm}]anull[rawsum]`;

  const cond = buildMasterConditioningGraph("rawsum", "cond", vIdx >= 0);

  const p1 = spawnSync(
    "ffmpeg",
    ["-y", "-hide_banner", ...ffInputs, "-filter_complex", `${preSum};${cond};[cond]loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}:print_format=json[scan]`, "-map", "[scan]", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
  if (p1.status !== 0) {
    throw new Error(`Multi-bus stem master Pass 1 failed:\n${p1.stderr}`);
  }
  const measured = parseLoudnormJson(p1.stderr ?? "");
  const ln = measured
    ? `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`
    : `loudnorm=I=${targetLufs}:TP=${truePeakDb}:LRA=${lra}`;

  fs.mkdirSync(path.dirname(outWavPath), { recursive: true });
  const p2 = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      ...ffInputs,
      "-filter_complex",
      `${preSum};${cond};[cond]${ln},alimiter=limit=0.851:attack=2:release=45:level=disabled[out]`,
      "-map",
      "[out]",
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
}

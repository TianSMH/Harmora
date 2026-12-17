import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { probeDurationMs } from "./shared";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveHumanizerPaths(): { python: string; script: string } | null {
  const envDir =
    process.env.HARMORA_VOICE_ENV && process.env.HARMORA_VOICE_ENV.trim().length > 0
      ? path.resolve(process.env.HARMORA_VOICE_ENV)
      : path.join(os.homedir(), ".cache", "harmora", "voice-env");
  const python =
    process.platform === "win32"
      ? path.join(envDir, "Scripts", "python.exe")
      : path.join(envDir, "bin", "python");
  if (!fs.existsSync(python)) return null;

  const candidates = [
    path.join(__dirname, "studio-humanizer.py"),
    process.env.HARMORA_SKILL_DIR
      ? path.join(process.env.HARMORA_SKILL_DIR, "scripts", "studio-humanizer.py")
      : "",
  ].filter(Boolean);
  const script = candidates.find((p) => fs.existsSync(p));
  if (!script) return null;
  return { python, script };
}

/**
 * Runs Spotify Pedalboard studio voice humanizer (SM7B proximity shelf, Neve analog warmth,
 * de-mud EQ, damped booth presence, and -54dBFS treated studio room-tone floor).
 * Returns path to a 48kHz stereo temp WAV if successful, or null to fall back cleanly to FFmpeg.
 */
function tryPedalboardHumanize(
  inputPath: string,
  mode: "podcast" | "podcast-intimate"
): { wavPath: string; cleanupPaths: string[] } | null {
  const paths = resolveHumanizerPaths();
  if (!paths) return null;

  const stamp = `${process.pid}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const tmpInWav = path.join(os.tmpdir(), `harmora-hum-in-${stamp}.wav`);
  const tmpOutWav = path.join(os.tmpdir(), `harmora-hum-out-${stamp}.wav`);
  const cleanupPaths = [tmpInWav, tmpOutWav];

  try {
    const dec = spawnSync(
      "ffmpeg",
      ["-y", "-i", inputPath, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", tmpInWav],
      { encoding: "utf8" }
    );
    if (dec.status !== 0 || !fs.existsSync(tmpInWav)) {
      cleanupPaths.forEach((p) => fs.rmSync(p, { force: true }));
      return null;
    }

    const run = spawnSync(
      paths.python,
      [paths.script, "--input", tmpInWav, "--output", tmpOutWav, "--mode", mode],
      { encoding: "utf8" }
    );
    if (run.status === 0 && fs.existsSync(tmpOutWav)) {
      return { wavPath: tmpOutWav, cleanupPaths };
    }
  } catch {
    // Graceful FFmpeg fallback
  }

  cleanupPaths.forEach((p) => fs.rmSync(p, { force: true }));
  return null;
}

export type VoiceEnvironment =
  | "podcast"
  | "podcast-intimate"
  | "underwater"
  | "cavern"
  | "phone"
  | "walkie-talkie"
  | "behind-wall"
  | "helmet"
  | "stadium"
  | "megaphone"
  | "raw";

export type VoiceDelivery = "podcast" | "conversational" | "excited" | "intimate" | "dramatic";

export const VOICE_ENVIRONMENTS: readonly VoiceEnvironment[] = [
  "podcast",
  "podcast-intimate",
  "underwater",
  "cavern",
  "phone",
  "walkie-talkie",
  "behind-wall",
  "helmet",
  "stadium",
  "megaphone",
  "raw",
] as const;

export const DELIVERY_PRESETS: Record<
  VoiceDelivery,
  {
    speed: number;
    cfgStrength: number;
    nfeSteps: number;
    defaultEnv: VoiceEnvironment;
    description: string;
  }
> = {
  podcast: {
    speed: 0.95,
    cfgStrength: 1.65,
    nfeSteps: 48,
    defaultEnv: "podcast",
    description: "Relaxed, natural, close-mic Waveform studio podcast conversation",
  },
  conversational: {
    speed: 0.96,
    cfgStrength: 1.7,
    nfeSteps: 48,
    defaultEnv: "podcast",
    description: "Warm everyday conversational delivery",
  },
  excited: {
    speed: 1.05,
    cfgStrength: 2.05,
    nfeSteps: 40,
    defaultEnv: "podcast",
    description: "Upbeat, energetic hook and reaction delivery",
  },
  intimate: {
    speed: 0.89,
    cfgStrength: 1.45,
    nfeSteps: 48,
    defaultEnv: "podcast-intimate",
    description: "Soft, close-mic storytelling and reflective delivery",
  },
  dramatic: {
    speed: 0.91,
    cfgStrength: 1.85,
    nfeSteps: 48,
    defaultEnv: "podcast",
    description: "Deliberate, grounded, authoritative emphasis",
  },
};

export function normalizeEnvironment(raw?: string): VoiceEnvironment {
  if (!raw || !raw.trim()) return "podcast";
  const key = raw.trim().toLowerCase().replace(/[_\s]+/g, "-");
  if (key === "studio" || key === "waveform" || key === "broadcast" || key === "default") {
    return "podcast";
  }
  if (key === "intimate" || key === "close" || key === "whisper" || key === "soft") {
    return "podcast-intimate";
  }
  if (key === "water" || key === "submerged" || key === "ocean" || key === "pool") {
    return "underwater";
  }
  if (key === "cave" || key === "cathedral" || key === "hall" || key === "echo") {
    return "cavern";
  }
  if (key === "call" || key === "telephone" || key === "cellphone" || key === "voicemail") {
    return "phone";
  }
  if (key === "radio" || key === "walkie" || key === "comms" || key === "police-radio") {
    return "walkie-talkie";
  }
  if (key === "muffled" || key === "wall" || key === "door" || key === "next-room") {
    return "behind-wall";
  }
  if (key === "spacesuit" || key === "astronaut" || key === "visor" || key === "eva") {
    return "helmet";
  }
  if (key === "arena" || key === "pa" || key === "pa-system" || key === "announcer") {
    return "stadium";
  }
  if (key === "bullhorn" || key === "intercom" || key === "loudspeaker") {
    return "megaphone";
  }
  if ((VOICE_ENVIRONMENTS as readonly string[]).includes(key)) {
    return key as VoiceEnvironment;
  }
  return "podcast";
}

export function normalizeDelivery(raw?: string): VoiceDelivery | undefined {
  if (!raw || !raw.trim()) return undefined;
  const key = raw.trim().toLowerCase().replace(/[_\s]+/g, "-");
  if (key === "podcast" || key === "waveform" || key === "studio") return "podcast";
  if (key === "conversational" || key === "natural" || key === "calm") return "conversational";
  if (key === "excited" || key === "hype" || key === "playful" || key === "energetic") return "excited";
  if (key === "intimate" || key === "soft" || key === "story" || key === "whisper") return "intimate";
  if (key === "dramatic" || key === "serious" || key === "deep") return "dramatic";
  return undefined;
}

/**
 * Core Waveform-Podcast-matched SM7B broadcast vocal conditioning chain (48kHz stereo).
 * Derived directly from 9-band spectral & EBU R128 analysis of MKBHD's Waveform Podcast:
 *  - Preserves warm low-mid proximity body (165-240Hz)
 *  - Cleans boxy/nasal TTS midrange excess (480Hz & 1120Hz)
 *  - Restores crisp studio consonant sheen & harmonic air above 12kHz (treble + aexciter)
 *  - Smooths sibilance with deesser
 *  - Uses gentle optical leveling (1.9:1, 18ms/180ms) to keep open ~16-17 dB human crest factor
 */
export const PODCAST_CORE_CHAIN = [
  "aresample=48000:resampler=soxr:precision=28",
  "aformat=sample_fmts=fltp:channel_layouts=stereo",
  "highpass=f=65:poles=2",
  "equalizer=f=175:t=q:w=0.9:g=4.8",
  "equalizer=f=480:t=q:w=1.15:g=-4.0",
  "equalizer=f=1120:t=q:w=1.25:g=-4.5",
  "equalizer=f=2800:t=q:w=1.4:g=1.8",
  "treble=g=3.8:f=7200:t=q:w=0.72",
  "aexciter=level_in=1:level_out=1:amount=1.15:drive=2.0:blend=0.22:freq=7600:ceil=16500",
  "deesser=i=0.40:m=0.52:f=0.55:s=o",
  "acompressor=threshold=-19dB:ratio=1.85:attack=18:release=185:knee=4:makeup=1.4",
].join(",");

/**
 * Applies a high-production studio podcast master or physical acoustic environment
 * to any single voice file (WAV/MP3) and exports either high-bitrate MP3 or 48kHz stereo WAV.
 */
export function applyVoiceEnvironment(
  inputPath: string,
  outputPath: string,
  envInput: string | VoiceEnvironment = "podcast",
  options: { format?: "mp3" | "wav"; bitrate?: string } = {}
): { durationMs: number; environment: VoiceEnvironment } {
  const env = normalizeEnvironment(envInput);
  const outExt = options.format ?? (outputPath.toLowerCase().endsWith(".wav") ? "wav" : "mp3");
  const bitrate = options.bitrate ?? "192k";
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const rawDurSec = Math.max(0.2, probeDurationMs(inputPath) / 1000);
  const humanizerMode = env === "podcast-intimate" ? "podcast-intimate" : "podcast";
  const humanized = env !== "raw" ? tryPedalboardHumanize(inputPath, humanizerMode) : null;
  const effectiveInput = humanized ? humanized.wavPath : inputPath;
  const baseVoiceStage = humanized
    ? "aformat=sample_fmts=fltp:channel_layouts=stereo,deesser=i=0.32:m=0.48:f=0.55:s=o"
    : PODCAST_CORE_CHAIN;

  const args: string[] = ["-y", "-i", effectiveInput];

  let filterComplex = "";

  if (env === "raw") {
    filterComplex =
      "[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,loudnorm=I=-15:TP=-1.0:LRA=8[out]";
  } else if (env === "podcast") {
    // High-production Waveform Podcast studio broadcast chain (Pedalboard analog warmth + room tone + -14.5 LUFS)
    filterComplex = `[0:a]${baseVoiceStage},loudnorm=I=-14.5:TP=-1.0:LRA=7.0[out]`;
  } else if (env === "podcast-intimate") {
    // Ultra-close-mic soft storytelling: deeper proximity warmth, velvety air, softer target loudness
    filterComplex = humanized
      ? `[0:a]${baseVoiceStage},loudnorm=I=-16.0:TP=-1.2:LRA=8.0[out]`
      : `[0:a]aresample=48000:resampler=soxr:precision=28,aformat=sample_fmts=fltp:channel_layouts=stereo,` +
        `highpass=f=60:poles=2,` +
        `equalizer=f=165:t=q:w=0.9:g=5.8,` +
        `equalizer=f=460:t=q:w=1.2:g=-4.2,` +
        `equalizer=f=1150:t=q:w=1.2:g=-4.6,` +
        `equalizer=f=3200:t=q:w=1.4:g=1.4,` +
        `treble=g=5.4:f=7600:t=q:w=0.68,` +
        `aexciter=level_in=1:level_out=1:amount=1.45:drive=1.9:blend=0.35:freq=7600:ceil=17000,` +
        `deesser=i=0.42:m=0.55:f=0.55:s=o,` +
        `acompressor=threshold=-22dB:ratio=1.65:attack=22:release=220:knee=5:makeup=1.2,` +
        `loudnorm=I=-16.0:TP=-1.2:LRA=8.0[out]`;
  } else if (env === "underwater") {
    // Physically submerged acoustics: steep lowpass absorption, murky hydro-resonance,
    // gentle fluid pitch/level ripple + organic filtered deep-water pressure & current rumble (zero synthetic beeps!)
    const totalDur = (rawDurSec + 0.55).toFixed(3);
    filterComplex =
      `[0:a]${baseVoiceStage},apad=pad_dur=0.55,` +
      `highpass=f=80:poles=2,` +
      `lowpass=f=490:poles=2,lowpass=f=650:poles=2,` +
      `equalizer=f=230:t=q:w=1.35:g=6.4,` +
      `vibrato=f=2.8:d=0.24,` +
      `tremolo=f=2.1:d=0.16,` +
      `aecho=0.82:0.78:28|64|112:0.44|0.30|0.16,` +
      `afade=t=out:st=${Math.max(0.1, rawDurSec + 0.3).toFixed(3)}:d=0.25[voice];` +
      `anoisesrc=color=brown:sample_rate=48000:duration=${totalDur}:seed=77[bn];` +
      `[bn]lowpass=f=190:poles=2,equalizer=f=90:t=q:w=1.0:g=4.5,aformat=channel_layouts=stereo,` +
      `volume='0.18*(0.72+0.28*sin(2*PI*0.32*t))':eval=frame,afade=t=in:st=0:d=0.2,afade=t=out:st=${Math.max(0.1, rawDurSec + 0.25).toFixed(3)}:d=0.3[depth];` +
      `anoisesrc=color=pink:sample_rate=48000:duration=${totalDur}:seed=93[pn];` +
      `[pn]bandpass=f=340:width_type=q:w=1.8,lowpass=f=560:poles=2,aformat=channel_layouts=stereo,` +
      `volume='0.075*(0.55+0.45*sin(2*PI*1.3*t)*sin(2*PI*0.47*t))':eval=frame,aecho=0.8:0.7:45|92:0.35|0.18,` +
      `afade=t=in:st=0:d=0.15,afade=t=out:st=${Math.max(0.1, rawDurSec + 0.2).toFixed(3)}:d=0.3[current];` +
      `[voice][depth][current]amix=inputs=3:duration=first:normalize=0,loudnorm=I=-16.0:TP=-1.2:LRA=7.5[out]`;
  } else if (env === "cavern") {
    // Deep stone chamber: distance air damping + multi-tap reflective stone tails
    const tailSec = 1.35;
    filterComplex =
      `[0:a]${baseVoiceStage},apad=pad_dur=${tailSec},` +
      `equalizer=f=150:t=q:w=1.0:g=3.0,` +
      `lowpass=f=5400:poles=1,` +
      `aecho=0.72:0.86:92|198|345|540:0.48|0.34|0.22|0.12,` +
      `afade=t=out:st=${Math.max(0.1, rawDurSec + tailSec - 0.35).toFixed(3)}:d=0.35,` +
      `loudnorm=I=-15.5:TP=-1.0:LRA=8.0[out]`;
  } else if (env === "phone") {
    // Realistic ITU telephone handset: sharp 340Hz-3.3kHz band, crisp transducer saturation, tight AGC
    const totalDur = (rawDurSec + 0.15).toFixed(3);
    filterComplex =
      `[0:a]${baseVoiceStage},apad=pad_dur=0.15,` +
      `highpass=f=340:poles=2,lowpass=f=3300:poles=2,` +
      `equalizer=f=1350:t=q:w=1.0:g=4.8,` +
      `acompressor=threshold=-22dB:ratio=4.5:attack=4:release=55:makeup=2,` +
      `acrusher=bits=10:mode=log:mix=0.22[v];` +
      `anoisesrc=color=pink:sample_rate=48000:duration=${totalDur}:seed=19[hn];` +
      `[hn]bandpass=f=1600:w=0.8,aformat=channel_layouts=stereo,volume=0.012[hiss];` +
      `[v][hiss]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-15.5:TP=-1.0:LRA=6.0[out]`;
  } else if (env === "walkie-talkie") {
    // Tactical two-way radio: gritty narrowband voice + static floor + start/end squelch chirps
    const totalDur = (rawDurSec + 0.32).toFixed(3);
    filterComplex =
      `[0:a]${baseVoiceStage},adelay=110|110,apad=pad_dur=0.21,` +
      `highpass=f=430:poles=2,lowpass=f=2800:poles=2,` +
      `equalizer=f=1650:t=q:w=0.9:g=6.2,` +
      `acompressor=threshold=-24dB:ratio=6.0:attack=3:release=45:makeup=3,` +
      `acrusher=bits=8:mode=log:mix=0.38[v];` +
      `anoisesrc=color=white:sample_rate=48000:duration=${totalDur}:seed=31[st];` +
      `[st]bandpass=f=1800:w=0.9,aformat=channel_layouts=stereo,volume=0.026[static];` +
      `anoisesrc=color=white:sample_rate=48000:duration=0.085:seed=37[sq1n];` +
      `aevalsrc='0.35*sin(2*PI*1480*t)*exp(-t*28)':s=48000:d=0.085[sq1b];` +
      `[sq1n][sq1b]amix=inputs=2:normalize=0,bandpass=f=1700:w=0.8,aformat=channel_layouts=stereo,volume=0.38[sq1];` +
      `anoisesrc=color=white:sample_rate=48000:duration=0.095:seed=43[sq2n];` +
      `[sq2n]bandpass=f=2100:w=0.9,aformat=channel_layouts=stereo,volume=0.34,adelay=${Math.round((rawDurSec + 0.14) * 1000)}|${Math.round((rawDurSec + 0.14) * 1000)}[sq2];` +
      `[v][static][sq1][sq2]amix=inputs=4:duration=first:normalize=0,loudnorm=I=-15.5:TP=-1.0:LRA=5.5[out]`;
  } else if (env === "behind-wall") {
    // Talking behind a closed door / drywall in the next room
    filterComplex =
      `[0:a]${baseVoiceStage},apad=pad_dur=0.25,` +
      `lowpass=f=390:poles=2,lowpass=f=640:poles=2,` +
      `equalizer=f=145:t=q:w=1.1:g=4.5,` +
      `equalizer=f=900:t=q:w=0.8:g=-6.0,` +
      `aecho=0.82:0.70:32|68:0.32|0.18,` +
      `loudnorm=I=-18.5:TP=-1.5:LRA=7.0[out]`;
  } else if (env === "helmet") {
    // Astronaut EVA spacesuit / visor interior: intimate glass-cavity resonance + faint cabin comms hum
    const totalDur = (rawDurSec + 0.2).toFixed(3);
    filterComplex =
      `[0:a]${baseVoiceStage},apad=pad_dur=0.2,` +
      `highpass=f=150:poles=2,lowpass=f=5200:poles=2,` +
      `equalizer=f=680:t=q:w=1.6:g=4.2,` +
      `equalizer=f=2150:t=q:w=1.4:g=3.4,` +
      `acompressor=threshold=-21dB:ratio=3.2:attack=6:release=85:makeup=2,` +
      `aecho=0.84:0.74:13|27:0.34|0.18[v];` +
      `anoisesrc=color=pink:sample_rate=48000:duration=${totalDur}:seed=61[h];` +
      `[h]bandpass=f=520:w=0.9,aformat=channel_layouts=stereo,volume=0.015[hum];` +
      `[v][hum]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-15.0:TP=-1.0:LRA=6.5[out]`;
  } else if (env === "stadium") {
    // Huge arena / outdoor PA loudspeaker projection with natural rhythmic slapback
    const tailSec = 1.45;
    filterComplex =
      `[0:a]${baseVoiceStage},apad=pad_dur=${tailSec},` +
      `highpass=f=220:poles=2,lowpass=f=5200:poles=2,` +
      `equalizer=f=1850:t=q:w=1.0:g=5.5,` +
      `acompressor=threshold=-20dB:ratio=3.5:attack=5:release=90:makeup=2,` +
      `aecho=0.72:0.84:165|340|560:0.46|0.28|0.15,` +
      `afade=t=out:st=${Math.max(0.1, rawDurSec + tailSec - 0.35).toFixed(3)}:d=0.35,` +
      `loudnorm=I=-15.0:TP=-1.0:LRA=7.5[out]`;
  } else if (env === "megaphone") {
    // Street bullhorn / intercom horn overdrive + outdoor slapback
    const tailSec = 0.65;
    filterComplex =
      `[0:a]${baseVoiceStage},apad=pad_dur=${tailSec},` +
      `highpass=f=480:poles=2,lowpass=f=3600:poles=2,` +
      `equalizer=f=1450:t=q:w=0.9:g=7.0,` +
      `acompressor=threshold=-24dB:ratio=5.5:attack=3:release=50:makeup=3,` +
      `acrusher=bits=9:mode=log:mix=0.30,` +
      `aecho=0.80:0.76:82|170:0.35|0.16,` +
      `loudnorm=I=-14.8:TP=-1.0:LRA=6.0[out]`;
  }

  args.push("-filter_complex", filterComplex, "-map", "[out]");
  if (outExt === "wav") {
    args.push("-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", outputPath);
  } else {
    args.push("-c:a", "libmp3lame", "-ar", "48000", "-ac", "2", "-b:a", bitrate, "-f", "mp3", outputPath);
  }

  let res;
  try {
    res = spawnSync("ffmpeg", args, { encoding: "utf8" });
  } finally {
    if (humanized) {
      humanized.cleanupPaths.forEach((p) => fs.rmSync(p, { force: true }));
    }
  }
  if (res.status !== 0 || !fs.existsSync(outputPath)) {
    throw new Error(`applyVoiceEnvironment(${env}) failed:\n${res.stderr}`);
  }

  return {
    durationMs: probeDurationMs(outputPath),
    environment: env,
  };
}

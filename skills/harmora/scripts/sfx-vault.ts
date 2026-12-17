import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getStringFlag, hasFlag, parseArgs, probeDurationMs, resolveRuntimeDir } from "./shared";

const USER_AGENT = "Harmora/4.9 (3-Pillar Hybrid SFX Engine: Offline Vault + Earshot + Openverse CC0)";

interface VaultRecipe {
  name: string;
  category: "transition" | "impact" | "ui" | "foley" | "mechanical";
  description: string;
  source:
    | { type: "github"; repo: string; branch: string; file: string }
    | { type: "earshot"; bankId: string; dur?: number; apex?: number; pitch?: string; fallbackFilterComplex: string; maxDurSec: number }
    | { type: "wikimedia"; queries: string[]; maxDurSec?: number; fallback?: VaultRecipe["source"] }
    | {
        type: "layered";
        inputs: Array<{ repo: string; branch: string; file: string }>;
        filterComplex: string;
        maxDurSec: number;
      }
    | { type: "lavfi"; filterComplex: string; maxDurSec: number };
  postFilter?: string;
  maxDurSec?: number;
  trimStartSilence?: boolean;
}

const KENNEY_UI = { repo: "Calinou/kenney-interface-sounds", branch: "master" };
const KENNEY_UI2 = { repo: "Calinou/kenney-ui-audio", branch: "master" };
const KENNEY_IMPACT = { repo: "Boyquotes/kenney-impact-sounds-for-godot", branch: "main" };

const VAULT_RECIPES: VaultRecipe[] = [
  // =========================================================================
  // 1. UI & TACTILE (Real Kenney CC0 Studio Recordings)
  // =========================================================================
  {
    name: "ui-click",
    category: "ui",
    description: "Crisp studio tactile UI click",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/click_003.wav" },
    maxDurSec: 0.4,
  },
  {
    name: "ui-toggle-on",
    category: "ui",
    description: "Snappy mechanical toggle ON",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/toggle_001.wav" },
    maxDurSec: 0.45,
  },
  {
    name: "ui-toggle-off",
    category: "ui",
    description: "Snappy mechanical toggle OFF",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/toggle_002.wav" },
    maxDurSec: 0.45,
  },
  {
    name: "ui-pop",
    category: "ui",
    description: "Punchy bright pop for captions, badges, and motion cards",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/drop_002.wav" },
    postFilter: "asetrate=48000*1.12,aresample=48000,equalizer=f=1800:t=q:w=1.2:g=3",
    maxDurSec: 0.4,
  },
  {
    name: "ui-pop-bubble",
    category: "ui",
    description: "Playful rounded bubble pop",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/pluck_001.wav" },
    maxDurSec: 0.45,
  },
  {
    name: "ui-confirm",
    category: "ui",
    description: "Clean positive confirmation chime",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/confirmation_002.wav" },
    maxDurSec: 0.7,
  },
  {
    name: "ui-error",
    category: "ui",
    description: "Clear negative buzz / alert error",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/error_004.wav" },
    maxDurSec: 0.6,
  },
  {
    name: "ui-glitch",
    category: "ui",
    description: "Short digital glitch / stutter burst",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/glitch_002.wav" },
    maxDurSec: 0.55,
  },
  {
    name: "key-type",
    category: "ui",
    description: "Tactile mechanical keystroke click",
    source: { type: "github", ...KENNEY_UI2, file: "addons/kenney_ui_audio/mouseclick1.wav" },
    postFilter: "highpass=f=220,equalizer=f=3200:t=q:w=1.3:g=3.5",
    maxDurSec: 0.25,
  },
  {
    name: "camera-shutter",
    category: "ui",
    description: "Crisp mechanical camera shutter snap",
    source: { type: "github", ...KENNEY_UI2, file: "addons/kenney_ui_audio/switch15.wav" },
    maxDurSec: 0.8,
  },

  // =========================================================================
  // 2. REAL RECORDED IMPACTS & HITS (Kenney Impact Foley + Cinema Layering)
  // =========================================================================
  {
    name: "impact-punch",
    category: "impact",
    description: "Real recorded heavy punch impact",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/impact_punch_heavy_000.ogg",
    },
    postFilter: "equalizer=f=95:t=q:w=1.1:g=4,equalizer=f=2400:t=q:w=1.4:g=2.5",
    maxDurSec: 0.85,
  },
  {
    name: "impact-cinematic",
    category: "impact",
    description: "Layered real punch + heavy metal + sub-boom + cinema hall tail",
    source: {
      type: "layered",
      inputs: [
        { ...KENNEY_IMPACT, file: "addons/kenney impact sounds/impact_punch_heavy_000.ogg" },
        { ...KENNEY_IMPACT, file: "addons/kenney impact sounds/impact_metal_heavy_002.ogg" },
      ],
      filterComplex:
        "aevalsrc='0.78*sin(2*PI*((92/4.5)*(1-exp(-4.5*t))+36*t))*exp(-t*2.1)*(1-exp(-t*180))':s=48000:d=1.6[sub];" +
        "[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.15[p];" +
        "[1:a]aresample=48000,aformat=channel_layouts=stereo,lowpass=f=3200,volume=0.55[m];" +
        "[sub]aformat=channel_layouts=stereo[sb];" +
        "[p][m][sb]amix=inputs=3:duration=longest:normalize=0,aecho=0.8:0.7:45|90:0.28|0.16,afade=t=out:st=1.25:d=0.35[out]",
      maxDurSec: 1.65,
    },
    trimStartSilence: true,
    maxDurSec: 1.65,
  },
  {
    name: "impact-wood",
    category: "impact",
    description: "Real recorded heavy wood slam / block hit",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/impact_wood_heavy_000.ogg",
    },
    maxDurSec: 0.9,
  },
  {
    name: "impact-metal",
    category: "impact",
    description: "Real recorded heavy metallic clang",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/impact_metal_heavy_000.ogg",
    },
    maxDurSec: 1.1,
  },
  {
    name: "impact-thud",
    category: "impact",
    description: "Real recorded heavy cushioned body/object thud",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/impact_soft_heavy_001.ogg",
    },
    postFilter: "equalizer=f=85:t=q:w=1.0:g=4.5",
    maxDurSec: 0.9,
  },
  {
    name: "impact-slap",
    category: "impact",
    description: "Crisp sharp slap / plank snap",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/impact_plank_medium_001.ogg",
    },
    postFilter: "equalizer=f=2800:t=q:w=1.2:g=3.5",
    maxDurSec: 0.75,
  },
  {
    name: "drop-sub",
    category: "impact",
    description: "Deep cinema 808 sub-bass drop (clean low-end anchor)",
    source: {
      type: "lavfi",
      filterComplex:
        "aevalsrc='0.9*sin(2*PI*((118/5.8)*(1-exp(-5.8*t))+34*t))*exp(-t*1.85)*(1-exp(-t*220))+0.14*sin(4*PI*((118/5.8)*(1-exp(-5.8*t))+34*t))*exp(-t*3.6)':s=48000:d=1.45[raw];" +
        "[raw]lowpass=f=240,aformat=channel_layouts=stereo,afade=t=out:st=1.15:d=0.3[out]",
      maxDurSec: 1.45,
    },
    trimStartSilence: false,
    maxDurSec: 1.45,
  },

  // =========================================================================
  // 3. TRANSITIONS, WHOOSHES & RISERS (Upgraded via Earshot Film Bank!)
  // =========================================================================
  {
    name: "whoosh-fast",
    category: "transition",
    description: "Earshot film-bank flick whoosh (exact apex ~0.14s)",
    source: {
      type: "earshot",
      bankId: "swipe/flick",
      dur: 0.48,
      apex: 0.14,
      maxDurSec: 0.52,
      fallbackFilterComplex:
        "anoisesrc=color=pink:sample_rate=48000:duration=0.48:seed=11[n];" +
        "[n]bandpass=f=950:width_type=q:w=0.9,volume='pow(sin(PI*min(1,t/0.46)),2.2)*1.8':eval=frame," +
        "aformat=channel_layouts=stereo,aecho=0.85:0.7:18:0.25,afade=t=out:st=0.38:d=0.1[out]",
    },
    trimStartSilence: false,
    maxDurSec: 0.55,
  },
  {
    name: "whoosh-deep",
    category: "transition",
    description: "Earshot pro cinema big swell whoosh (exact apex ~0.36s)",
    source: {
      type: "earshot",
      bankId: "pro_whoosh_big/swell",
      dur: 0.85,
      apex: 0.36,
      maxDurSec: 0.9,
      fallbackFilterComplex:
        "anoisesrc=color=brown:sample_rate=48000:duration=0.85:seed=23[b];" +
        "[b]lowpass=f=360,volume='pow(sin(PI*min(1,t/0.82)),1.9)*2.4':eval=frame,aformat=channel_layouts=stereo,afade=t=out:st=0.68:d=0.17[out]",
    },
    trimStartSilence: false,
    maxDurSec: 0.92,
  },
  {
    name: "whoosh-whip",
    category: "transition",
    description: "Earshot razor blade swish for fast whip-pan cuts (exact apex ~0.08s)",
    source: {
      type: "earshot",
      bankId: "swish/blade",
      dur: 0.36,
      apex: 0.08,
      maxDurSec: 0.4,
      fallbackFilterComplex:
        "anoisesrc=color=white:sample_rate=48000:duration=0.32:seed=41[w];" +
        "[w]bandpass=f=1850:width_type=q:w=1.3,volume='pow(sin(PI*min(1,t/0.30)),2.5)*1.5':eval=frame,aformat=channel_layouts=stereo,afade=t=out:st=0.24:d=0.08[out]",
    },
    trimStartSilence: false,
    maxDurSec: 0.42,
  },
  {
    name: "whoosh-air",
    category: "transition",
    description: "Earshot velvet brush swoosh for clean UI card & typography slides",
    source: {
      type: "earshot",
      bankId: "swipe/velvet",
      dur: 0.65,
      apex: 0.22,
      maxDurSec: 0.7,
      fallbackFilterComplex:
        "anoisesrc=color=pink:sample_rate=48000:duration=0.55:seed=53[n];" +
        "[n]bandpass=f=2200:width_type=q:w=0.75,volume='pow(sin(PI*min(1,t/0.52)),2.0)*1.3':eval=frame,aformat=channel_layouts=stereo,afade=t=out:st=0.42:d=0.13[out]",
    },
    trimStartSilence: false,
    maxDurSec: 0.72,
  },
  {
    name: "riser-tension",
    category: "transition",
    description: "Earshot pro reverse swell riser peaking sharply right into a drop",
    source: {
      type: "earshot",
      bankId: "pro_whoosh_big/reverse",
      dur: 1.15,
      apex: 0.92,
      maxDurSec: 1.2,
      fallbackFilterComplex:
        "anoisesrc=color=pink:sample_rate=48000:duration=1.2:seed=67[n];" +
        "[n]bandpass=f=1500:w=0.8,volume='pow(t/1.2,2.3)*1.7':eval=frame,aformat=channel_layouts=stereo,afade=t=out:st=1.15:d=0.05[out]",
    },
    trimStartSilence: false,
    maxDurSec: 1.25,
  },
  {
    name: "riser-reverse",
    category: "transition",
    description: "Reverse-reverb real metallic bell swell into a sudden cut",
    source: {
      type: "layered",
      inputs: [{ ...KENNEY_IMPACT, file: "addons/kenney impact sounds/impact_bell_heavy_000.ogg" }],
      filterComplex:
        "[0:a]aresample=48000,aformat=channel_layouts=stereo,apad=pad_dur=1.2," +
        "aecho=0.8:0.88:55|110|175:0.55|0.42|0.28,atrim=0:1.25,areverse,afade=t=in:st=0:d=0.18,afade=t=out:st=1.21:d=0.04[out]",
      maxDurSec: 1.26,
    },
    trimStartSilence: false,
    maxDurSec: 1.26,
  },
  {
    name: "tape-rewind",
    category: "transition",
    description: "Fast tape / vinyl reverse zip for time-rewind effects",
    source: {
      type: "layered",
      inputs: [{ ...KENNEY_UI, file: "addons/kenney_interface_sounds/scratch_002.wav" }],
      filterComplex:
        "aevalsrc='0.35*sin(2*PI*(320*t+(1900*0.72/2.7)*pow(t/0.72,2.7)-(140/(2*PI*38))*cos(2*PI*38*t)))*sin(PI*min(1,t/0.72))':s=48000:d=0.72[whir];" +
        "[0:a]aresample=48000,areverse,asetrate=48000*1.45,aresample=48000,volume=0.85[scr];" +
        "[whir][scr]amix=inputs=2:duration=first:normalize=0,bandpass=f=1800:w=0.65,aformat=channel_layouts=stereo,afade=t=out:st=0.64:d=0.08[out]",
      maxDurSec: 0.74,
    },
    trimStartSilence: false,
    maxDurSec: 0.74,
  },

  // =========================================================================
  // 4. DESTRUCTION, COMEDY & REAL FOLEY
  // =========================================================================
  {
    name: "glass-shatter",
    category: "foley",
    description: "Real recorded shattering glass impact",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/impact_glass_heavy_000.ogg",
    },
    postFilter: "equalizer=f=5500:t=q:w=1.1:g=3",
    maxDurSec: 1.2,
  },
  {
    name: "ceramic-crash",
    category: "foley",
    description: "Real recorded heavy ceramic plate/bowl crash",
    source: {
      type: "layered",
      inputs: [
        { ...KENNEY_IMPACT, file: "addons/kenney impact sounds/impact_plate_heavy_000.ogg" },
        { ...KENNEY_IMPACT, file: "addons/kenney impact sounds/impact_glass_medium_001.ogg" },
      ],
      filterComplex:
        "[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.1[a];" +
        "[1:a]aresample=48000,aformat=channel_layouts=stereo,adelay=35|35,volume=0.65[b];" +
        "[a][b]amix=inputs=2:duration=longest:normalize=0[out]",
      maxDurSec: 1.2,
    },
    maxDurSec: 1.2,
  },
  {
    name: "paper-rip",
    category: "foley",
    description: "Crisp paper tear / scratch foley",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/scratch_004.wav" },
    maxDurSec: 1.1,
  },
  {
    name: "paper-flip",
    category: "foley",
    description: "Crisp book / page turn rustle",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/scroll_003.wav" },
    maxDurSec: 0.9,
  },
  {
    name: "water-splash",
    category: "foley",
    description: "Clean liquid splash + wet droplet scatter",
    source: {
      type: "layered",
      inputs: [
        { ...KENNEY_IMPACT, file: "addons/kenney impact sounds/impact_soft_medium_003.ogg" },
        { ...KENNEY_UI, file: "addons/kenney_interface_sounds/pluck_002.wav" },
      ],
      filterComplex:
        "anoisesrc=color=pink:sample_rate=48000:duration=0.72:seed=88[n];" +
        "[n]bandpass=f=2400:width_type=q:w=0.65,volume='exp(-t*5.5)*(1-exp(-t*95))*1.6':eval=frame[spray];" +
        "[0:a]aresample=48000,lowpass=f=1200,volume=1.1[plop];" +
        "[1:a]aresample=48000,adelay=45|45,asetrate=48000*1.35,aresample=48000,volume=0.55[drop];" +
        "[spray][plop][drop]amix=inputs=3:duration=first:normalize=0,aformat=channel_layouts=stereo,aecho=0.8:0.65:22|48:0.25|0.12,afade=t=out:st=0.58:d=0.14[out]",
      maxDurSec: 0.74,
    },
    trimStartSilence: false,
    maxDurSec: 0.74,
  },
  {
    name: "comic-bonk",
    category: "foley",
    description: "Hollow wooden cartoon bonk (real wood hit + resonant hollow knock)",
    source: {
      type: "layered",
      inputs: [{ ...KENNEY_IMPACT, file: "addons/kenney impact sounds/impact_wood_heavy_001.ogg" }],
      filterComplex:
        "[0:a]aresample=48000,asetrate=48000*1.28,aresample=48000,aformat=channel_layouts=stereo[w];" +
        "aevalsrc='0.7*sin(2*PI*((440/10)*(1-exp(-10*t))+195*t))*exp(-t*12)*(1-exp(-t*400))':s=48000:d=0.45[h];" +
        "[h]aformat=channel_layouts=stereo[hs];" +
        "[w][hs]amix=inputs=2:duration=longest:normalize=0[out]",
      maxDurSec: 0.55,
    },
    maxDurSec: 0.55,
  },
  {
    name: "bell-ding",
    category: "foley",
    description: "Real recorded bright metallic service bell ding",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/impact_bell_heavy_002.ogg",
    },
    postFilter: "asetrate=48000*1.35,aresample=48000",
    maxDurSec: 1.3,
  },
  {
    name: "cash-register",
    category: "foley",
    description: "Bright confirmation chime / cha-ching",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/confirmation_004.wav" },
    maxDurSec: 1.4,
  },

  // =========================================================================
  // 5. ENVIRONMENT & MECHANICAL FOLEY
  // =========================================================================
  {
    name: "footstep-hard",
    category: "mechanical",
    description: "Real recorded hard concrete footstep",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/footstep_concrete_000.ogg",
    },
    maxDurSec: 0.5,
  },
  {
    name: "door-slam",
    category: "mechanical",
    description: "Real recorded solid wooden door slam",
    source: {
      type: "github",
      ...KENNEY_IMPACT,
      file: "addons/kenney impact sounds/impact_wood_heavy_003.ogg",
    },
    maxDurSec: 1.3,
  },
  {
    name: "switch-heavy",
    category: "mechanical",
    description: "Heavy tactile mechanical lever / industrial switch clack",
    source: { type: "github", ...KENNEY_UI2, file: "addons/kenney_ui_audio/switch10.wav" },
    postFilter: "equalizer=f=180:t=q:w=1.2:g=3.5",
    maxDurSec: 0.45,
  },
  {
    name: "spark-zap",
    category: "mechanical",
    description: "Crisp electric arc / glitch spark burst",
    source: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/glitch_004.wav" },
    postFilter: "highpass=f=350,equalizer=f=4200:t=q:w=1.2:g=4",
    maxDurSec: 0.6,
  },
];

function resolveSkillDir(): string {
  if (process.env.HARMORA_SKILL_DIR) return path.resolve(process.env.HARMORA_SKILL_DIR);
  return path.resolve(path.dirname(process.argv[1]), "..");
}

function resolveSourcesCacheDir(): string {
  return path.join(os.homedir(), ".cache", "harmora", "sfx-sources");
}

function resolveCustomSfxDir(): string {
  const skillDir = resolveSkillDir();
  return path.resolve(skillDir, "..", "..", "harmora-sfx");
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

function sanitizeSlug(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!clean) throw new Error(`Invalid SFX slug: "${raw}"`);
  return clean;
}

/**
 * Pure-Node fast PCM16 WAV peak-RMS apex detector (<2ms per WAV).
 * Finds the exact millisecond where the sound's acoustic energy peaks (12ms sliding window).
 */
export function measureWavApexMs(wavPath: string): number {
  const buf = fs.readFileSync(wavPath);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF") return 0;

  let offset = 12;
  let sampleRate = 48000;
  let channels = 2;
  let dataStart = -1;
  let dataLen = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt " && offset + 24 <= buf.length) {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
    } else if (id === "data") {
      dataStart = offset + 8;
      dataLen = Math.min(size, buf.length - dataStart);
      break;
    }
    offset += 8 + size + (size % 2);
  }

  if (dataStart < 0 || dataLen < 4 || sampleRate <= 0 || channels <= 0) return 0;

  const bytesPerFrame = channels * 2;
  const totalFrames = Math.floor(dataLen / bytesPerFrame);
  const winFrames = Math.max(1, Math.floor(sampleRate * 0.003)); // 3ms RMS window (matches qa.ts)
  const stepFrames = Math.max(1, Math.floor(winFrames / 2)); // 1.5ms stride

  let bestEnergy = -1;
  let bestStartFrame = 0;

  const limit = Math.max(0, totalFrames - winFrames);
  for (let start = 0; start <= limit; start += stepFrames) {
    let sumSq = 0;
    for (let f = start; f < start + winFrames; f++) {
      let frameSample = 0;
      const bytePos = dataStart + f * bytesPerFrame;
      for (let ch = 0; ch < channels; ch++) {
        frameSample += buf.readInt16LE(bytePos + ch * 2) / 32768;
      }
      frameSample /= channels;
      sumSq += frameSample * frameSample;
    }
    if (sumSq > bestEnergy) {
      bestEnergy = sumSq;
      bestStartFrame = start;
    }
  }

  return Number(((bestStartFrame / sampleRate) * 1000).toFixed(1));
}

async function downloadFile(url: string, dest: string): Promise<void> {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 256) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
}

async function fetchGithubAsset(repo: string, branch: string, file: string): Promise<string> {
  const safeName = `${repo.replace(/\//g, "__")}__${path.basename(file)}`;
  const dest = path.join(resolveSourcesCacheDir(), "github", safeName);
  const encodedPath = file
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const url = `https://raw.githubusercontent.com/${repo}/${branch}/${encodedPath}`;
  await downloadFile(url, dest);
  return dest;
}

function detectAudioLevels(audioPath: string): { peakDb: number; meanDb: number } {
  const res = spawnSync("ffmpeg", ["-i", audioPath, "-af", "volumedetect", "-f", "null", "-"], {
    encoding: "utf8",
  });
  const stderr = res.stderr || "";
  const pm = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/i);
  const mm = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/i);
  return {
    peakDb: pm ? parseFloat(pm[1]) : -1.5,
    meanDb: mm ? parseFloat(mm[1]) : -20.0,
  };
}

function detectPeakDb(audioPath: string): number {
  return detectAudioLevels(audioPath).peakDb;
}

/**
 * Checks whether a clip has harsh, ear-fatiguing high-mid energy (2.2-6 kHz, e.g. kettles/whistles/sirens)
 * by comparing bandpassed 2.2-6 kHz RMS against fullband RMS.
 */
function isPiercingHighMid(audioPath: string, fullMeanDb: number): boolean {
  const res = spawnSync(
    "ffmpeg",
    ["-i", audioPath, "-af", "highpass=f=2200,lowpass=f=6500,volumedetect", "-f", "null", "-"],
    { encoding: "utf8" }
  );
  const mm = (res.stderr || "").match(/mean_volume:\s*([-\d.]+)\s*dB/i);
  if (!mm) return false;
  const hiMeanDb = parseFloat(mm[1]);
  // If >40% of energy lives in the piercing 2.2-6.5kHz ear-sensitivity peak (within 4.5 dB of fullband RMS)
  return Number.isFinite(hiMeanDb) && hiMeanDb > fullMeanDb - 4.5;
}

function masterToVaultWav(
  ffmpegArgs: string[],
  outWav: string,
  options: {
    maxDurSec?: number;
    trimStartSilence?: boolean;
    postFilter?: string;
    targetMeanRmsDb?: number;
    targetPeakDb?: number;
    tameHighs?: boolean;
  }
): { durationMs: number; peakDb: number; meanDb: number; apexMs: number; deHarshed: boolean } {
  fs.mkdirSync(path.dirname(outWav), { recursive: true });
  const stage1 = `${outWav}.s1.wav`;

  const res1 = spawnSync("ffmpeg", ["-y", ...ffmpegArgs, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", stage1], {
    encoding: "utf8",
  });
  if (res1.status !== 0 || !fs.existsSync(stage1)) {
    throw new Error(`FFmpeg stage 1 failed for ${path.basename(outWav)}:\n${res1.stderr}`);
  }

  const trimChain: string[] = [];
  if (options.trimStartSilence !== false) {
    trimChain.push("silenceremove=start_periods=1:start_duration=0.004:start_threshold=-45dB");
  }
  if (options.postFilter) {
    trimChain.push(options.postFilter);
  }
  if (options.maxDurSec) {
    trimChain.push(`atrim=0:${options.maxDurSec.toFixed(3)}`);
  }

  const stage2 = `${outWav}.s2.wav`;
  if (trimChain.length > 0) {
    const res2 = spawnSync(
      "ffmpeg",
      ["-y", "-i", stage1, "-af", trimChain.join(","), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", stage2],
      { encoding: "utf8" }
    );
    fs.rmSync(stage1, { force: true });
    if (res2.status !== 0 || !fs.existsSync(stage2)) {
      throw new Error(`FFmpeg stage 2 failed for ${path.basename(outWav)}:\n${res2.stderr}`);
    }
  } else {
    fs.renameSync(stage1, stage2);
  }

  // Dual Peak + RMS Perceptual Loudness Balancing + ACTUAL-DURATION Tail Fade (fixes end-click bug!)
  const actualDurSec = Math.max(0.015, probeDurationMs(stage2) / 1000);
  const fadeDur = Math.min(0.06, Math.max(0.008, actualDurSec * 0.25));
  const fadeStart = Math.max(0.0, actualDurSec - fadeDur);

  const raw = detectAudioLevels(stage2);
  const harsh = Boolean(options.tameHighs) || isPiercingHighMid(stage2, raw.meanDb);
  const targetPeak = options.targetPeakDb ?? -2.0;
  const targetMeanRms = options.targetMeanRmsDb ?? (harsh ? -22.5 : -20.0);

  const gainForPeak = Number.isFinite(raw.peakDb) ? targetPeak - raw.peakDb : 0;
  const gainForRms = Number.isFinite(raw.meanDb) ? targetMeanRms - raw.meanDb : 0;
  const gainDb = Math.max(-28, Math.min(20, Math.min(gainForPeak, gainForRms)));

  const finalFilters: string[] = [];
  if (harsh) {
    // Smooth Fletcher-Munson ear-protection shelf on piercing 2.5-6 kHz frequencies (kettles, whistles, alarms)
    finalFilters.push("equalizer=f=3200:t=q:w=1.2:g=-4.5", "equalizer=f=5200:t=q:w=1.4:g=-3.5");
  }
  finalFilters.push(
    `volume=${gainDb.toFixed(2)}dB`,
    `afade=t=out:curve=hsin:st=${fadeStart.toFixed(4)}:d=${fadeDur.toFixed(4)}`,
    "alimiter=limit=0.88:attack=2:release=40"
  );

  const res3 = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      stage2,
      "-af",
      finalFilters.join(","),
      "-ar",
      "48000",
      "-ac",
      "2",
      "-c:a",
      "pcm_s16le",
      outWav,
    ],
    { encoding: "utf8" }
  );
  fs.rmSync(stage2, { force: true });
  if (res3.status !== 0 || !fs.existsSync(outWav)) {
    throw new Error(`FFmpeg normalize failed for ${path.basename(outWav)}:\n${res3.stderr}`);
  }

  const finalLevels = detectAudioLevels(outWav);
  return {
    durationMs: probeDurationMs(outWav),
    peakDb: finalLevels.peakDb,
    meanDb: finalLevels.meanDb,
    apexMs: measureWavApexMs(outWav),
    deHarshed: harsh,
  };
}

function renderWithEarshotBank(
  bankId: string,
  outRawWav: string,
  opts: { dur?: number; apex?: number; pitch?: string }
): boolean {
  const py = resolveVoicePythonOrNull();
  if (!py) return false;
  fs.mkdirSync(path.dirname(outRawWav), { recursive: true });
  const args = ["-m", "earshot", "sfx", "render", bankId, "-o", outRawWav];
  if (typeof opts.dur === "number") args.push("--dur", String(opts.dur));
  if (typeof opts.apex === "number") args.push("--apex", String(opts.apex));
  if (opts.pitch) args.push("--pitch", opts.pitch);

  const res = spawnSync(py, args, { encoding: "utf8" });
  return res.status === 0 && fs.existsSync(outRawWav) && fs.statSync(outRawWav).size > 512;
}

async function buildOneVaultSound(
  recipe: VaultRecipe,
  vaultDir: string,
  rebuild: boolean
): Promise<{
  name: string;
  category: string;
  description: string;
  durationMs: number;
  peakDb: number;
  apexMs: number;
  origin: string;
}> {
  const outWav = path.join(vaultDir, `${recipe.name}.wav`);
  if (!rebuild && fs.existsSync(outWav) && fs.statSync(outWav).size > 1000) {
    return {
      name: recipe.name,
      category: recipe.category,
      description: recipe.description,
      durationMs: probeDurationMs(outWav),
      peakDb: detectPeakDb(outWav),
      apexMs: measureWavApexMs(outWav),
      origin: "cached",
    };
  }

  const src = recipe.source;
  let origin = "cc0";
  let stats: { durationMs: number; peakDb: number; apexMs: number };

  if (src.type === "earshot") {
    const rawTmp = `${outWav}.earshot.wav`;
    const ok = renderWithEarshotBank(src.bankId, rawTmp, {
      dur: src.dur,
      apex: src.apex,
      pitch: src.pitch,
    });
    if (ok) {
      origin = `earshot:${src.bankId}`;
      stats = masterToVaultWav(["-i", rawTmp], outWav, {
        maxDurSec: recipe.maxDurSec ?? src.maxDurSec,
        trimStartSilence: recipe.trimStartSilence,
        postFilter: recipe.postFilter,
      });
      fs.rmSync(rawTmp, { force: true });
    } else {
      origin = "sculpted-acoustic-fallback";
      stats = masterToVaultWav(["-filter_complex", src.fallbackFilterComplex, "-map", "[out]"], outWav, {
        maxDurSec: recipe.maxDurSec ?? src.maxDurSec,
        trimStartSilence: recipe.trimStartSilence,
        postFilter: recipe.postFilter,
      });
    }
  } else if (src.type === "github") {
    const localFile = await fetchGithubAsset(src.repo, src.branch, src.file);
    origin = `kenney-cc0:${path.basename(src.file)}`;
    stats = masterToVaultWav(["-i", localFile], outWav, {
      maxDurSec: recipe.maxDurSec,
      trimStartSilence: recipe.trimStartSilence,
      postFilter: recipe.postFilter,
    });
  } else if (src.type === "layered") {
    const files: string[] = [];
    for (const inp of src.inputs) {
      files.push(await fetchGithubAsset(inp.repo, inp.branch, inp.file));
    }
    origin = `layered-cc0:${src.inputs.map((x) => path.basename(x.file)).join("+")}`;
    const ffArgs: string[] = [];
    for (const f of files) ffArgs.push("-i", f);
    ffArgs.push("-filter_complex", src.filterComplex, "-map", "[out]");
    stats = masterToVaultWav(ffArgs, outWav, {
      maxDurSec: recipe.maxDurSec ?? src.maxDurSec,
      trimStartSilence: recipe.trimStartSilence,
      postFilter: recipe.postFilter,
    });
  } else if (src.type === "lavfi") {
    origin = "sculpted-acoustic";
    stats = masterToVaultWav(["-filter_complex", src.filterComplex, "-map", "[out]"], outWav, {
      maxDurSec: recipe.maxDurSec ?? src.maxDurSec,
      trimStartSilence: recipe.trimStartSilence,
      postFilter: recipe.postFilter,
    });
  } else {
    throw new Error(`Unsupported source type for ${recipe.name}`);
  }

  return {
    name: recipe.name,
    category: recipe.category,
    description: recipe.description,
    durationMs: stats.durationMs,
    peakDb: stats.peakDb,
    apexMs: stats.apexMs,
    origin,
  };
}

function syncCustomDropInSfx(customOutDir: string): string[] {
  const srcDir = resolveCustomSfxDir();
  if (!fs.existsSync(srcDir)) return [];
  const audioFiles = fs
    .readdirSync(srcDir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.(wav|mp3|ogg|m4a|flac)$/i.test(e.name));

  if (audioFiles.length === 0) return [];
  fs.mkdirSync(customOutDir, { recursive: true });

  const synced: string[] = [];
  for (const entry of audioFiles) {
    const rawPath = path.join(srcDir, entry.name);
    const slug = sanitizeSlug(path.basename(entry.name, path.extname(entry.name)));
    const outWav = path.join(customOutDir, `${slug}.wav`);
    masterToVaultWav(["-i", rawPath], outWav, { trimStartSilence: true, maxDurSec: 8.0 });
    synced.push(slug);
  }
  return synced;
}

function copyDir(src: string, dest: string): void {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

function writeVaultApexModule(
  skillDir: string,
  runtimeDir: string,
  catalog: Array<{ cue: string; apexMs: number }>
): void {
  const lines = [
    "// Auto-generated by sfx-vault.ts — measured peak RMS apex offset (ms) for every vault SFX.",
    "// Enables 0ms-offset `hitAtFrame` sync in AudioMix.",
    "export const VAULT_APEX_MS: Record<string, number> = {",
    ...catalog.map((c) => `  "${c.cue}": ${c.apexMs},`),
    "};",
    "",
  ];
  const content = lines.join("\n");
  const templatePath = path.join(skillDir, "runtime-template", "src", "core", "vaultApex.ts");
  if (fs.existsSync(path.dirname(templatePath))) {
    fs.writeFileSync(templatePath, content, "utf8");
  }
  const rtPath = path.join(runtimeDir, "src", "core", "vaultApex.ts");
  if (fs.existsSync(path.dirname(rtPath))) {
    fs.writeFileSync(rtPath, content, "utf8");
  }
}

// =========================================================================
// SUBCOMMAND: `harmora.mjs sfx make "<prompt>" --name <slug> [--out <dir>]`
// Powered by MIT CPU-only Earshot (922 designs + frame-aimed film bank!)
// =========================================================================
function cmdMake(
  promptOrId: string,
  flags: Record<string, string | boolean>
): void {
  const py = resolveVoicePythonOrNull();
  if (!py) {
    throw new Error(
      "Harmora Python environment not found. Run `node skills/harmora/scripts/harmora.mjs voice setup` first."
    );
  }

  const bankId = getStringFlag(flags, "id");
  const slug = sanitizeSlug(getStringFlag(flags, "name") || promptOrId.slice(0, 32));
  const outDirFlag = getStringFlag(flags, "out");
  const durStr = getStringFlag(flags, "dur");
  const apexStr = getStringFlag(flags, "apex");
  const pitch = getStringFlag(flags, "pitch");
  const seed = getStringFlag(flags, "seed");

  const skillDir = resolveSkillDir();
  const runtimeDir = resolveRuntimeDir();
  const targetDir = outDirFlag ? path.resolve(outDirFlag) : resolveCustomSfxDir();
  fs.mkdirSync(targetDir, { recursive: true });

  const rawTmp = path.join(os.tmpdir(), `harmora-earshot-${Date.now()}-${slug}.wav`);
  const outWav = path.join(targetDir, `${slug}.wav`);

  let label = "";
  if (bankId) {
    const args = ["-m", "earshot", "sfx", "render", bankId, "-o", rawTmp];
    if (durStr) args.push("--dur", durStr);
    if (apexStr) args.push("--apex", apexStr);
    if (pitch) args.push("--pitch", pitch);
    const res = spawnSync(py, args, { encoding: "utf8" });
    if (res.status !== 0 || !fs.existsSync(rawTmp)) {
      throw new Error(`earshot sfx render "${bankId}" failed:\n${res.stderr || res.stdout}`);
    }
    label = `earshot:bank:${bankId}`;
  } else {
    const args = ["-m", "earshot", "make", promptOrId, "-o", rawTmp];
    if (seed) args.push("--seed", seed);
    const res = spawnSync(py, args, { encoding: "utf8" });
    if (res.status !== 0 || !fs.existsSync(rawTmp)) {
      throw new Error(`earshot make "${promptOrId}" failed:\n${res.stderr || res.stdout}`);
    }
    const firstLine = (res.stdout || "").split(/\r?\n/).find((l) => l.includes(":"))?.trim() || "earshot:make";
    label = firstLine.slice(0, 80);
  }

  const stats = masterToVaultWav(["-i", rawTmp], outWav, {
    trimStartSilence: !apexStr,
    maxDurSec: durStr ? Math.min(10, parseFloat(durStr) + 0.5) : 6.0,
  });
  fs.rmSync(rawTmp, { force: true });

  // Mirror immediately to runtime public assets if saving into harmora-sfx/
  let cueName = outWav;
  if (!outDirFlag) {
    const skillCustom = path.join(skillDir, "assets", "sfx-custom");
    const rtCustom = path.join(runtimeDir, "public", "assets", "sfx-custom");
    fs.mkdirSync(skillCustom, { recursive: true });
    fs.mkdirSync(rtCustom, { recursive: true });
    fs.copyFileSync(outWav, path.join(skillCustom, `${slug}.wav`));
    fs.copyFileSync(outWav, path.join(rtCustom, `${slug}.wav`));
    cueName = `custom/${slug}`;
  }

  console.log(
    `[harmora:sfx] ✓ ${cueName} | ${stats.durationMs}ms | apex ${stats.apexMs}ms | peak ${stats.peakDb.toFixed(1)}dB | ${label}`
  );
}

// =========================================================================
// SUBCOMMAND: `harmora.mjs sfx fetch "<query>" --name <slug> [--out <dir>]`
// Powered by Openverse CC0 API (5M+ Freesound real recordings, ZERO API key!)
// =========================================================================
async function cmdFetchOpenverse(
  query: string,
  flags: Record<string, string | boolean>
): Promise<void> {
  const slug = sanitizeSlug(getStringFlag(flags, "name") || query.slice(0, 32));
  const outDirFlag = getStringFlag(flags, "out");
  const maxDurSec = Math.max(0.4, Math.min(12, parseFloat(getStringFlag(flags, "max-dur") || "3.5") || 3.5));
  const pickIdx = Math.max(0, parseInt(getStringFlag(flags, "pick") || "0", 10) || 0);
  const allowAmbience = hasFlag(flags, "ambience") || /\b(rain|wind|ocean|waterfall|crowd|ambience|fire|room|hum|river)\b/i.test(query);

  const skillDir = resolveSkillDir();
  const runtimeDir = resolveRuntimeDir();
  const targetDir = outDirFlag ? path.resolve(outDirFlag) : resolveCustomSfxDir();
  fs.mkdirSync(targetDir, { recursive: true });

  const openverseCacheDir = path.join(resolveSourcesCacheDir(), "openverse");
  fs.mkdirSync(openverseCacheDir, { recursive: true });

  const apiUrl =
    "https://api.openverse.org/v1/audio/?" +
    new URLSearchParams({
      q: query,
      license: "cc0",
      page_size: "18",
    }).toString();

  const res = await fetch(apiUrl, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) {
    throw new Error(`Openverse API failed (HTTP ${res.status}) for "${query}"`);
  }

  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      title?: string;
      url?: string;
      source?: string;
      duration?: number;
      filetype?: string;
      license?: string;
    }>;
  };

  const badTitle = /\b(distort|distortion|peaked|clipping|voice|speech|talking|talk|singing|vocal|podcast|interview|song|music|melody|guitar|piano|loop pack)\b/i;
  const queryWantsVocal = /\b(voice|speech|talk|crowd|applause|cheer|laugh|scream)\b/i.test(query);

  const candidates = (data.results ?? [])
    .filter((item) => {
      if (!item.url || !item.title) return false;
      if (!queryWantsVocal && badTitle.test(item.title)) return false;
      const durMs = typeof item.duration === "number" ? item.duration : 0;
      if (durMs > 0 && durMs < 90) return false;
      if (!allowAmbience && durMs > 18_000) return false;
      return true;
    })
    .sort((a, b) => {
      // Prefer Freesound CC0 recordings with concise duration closest to ideal one-shot length
      const aFs = a.source === "freesound" ? 0 : 1;
      const bFs = b.source === "freesound" ? 0 : 1;
      if (aFs !== bFs) return aFs - bFs;
      const idealMs = allowAmbience ? 5000 : 1400;
      const aDiff = Math.abs((a.duration ?? 3000) - idealMs);
      const bDiff = Math.abs((b.duration ?? 3000) - idealMs);
      return aDiff - bDiff;
    });

  if (candidates.length === 0) {
    throw new Error(`No clean CC0 Openverse recordings found for "${query}". Try \`sfx make "${query}"\` via earshot instead.`);
  }

  const chosen = candidates[Math.min(pickIdx, candidates.length - 1)];
  const hash = crypto.createHash("sha1").update(chosen.url!).digest("hex").slice(0, 12);
  const ext = chosen.filetype ? `.${chosen.filetype.replace(/^\./, "")}` : ".mp3";
  const cachedRaw = path.join(openverseCacheDir, `${slug}-${hash}${ext}`);
  await downloadFile(chosen.url!, cachedRaw);

  const outWav = path.join(targetDir, `${slug}.wav`);
  const rawDurMs = probeDurationMs(cachedRaw);

  // If recording is significantly longer than maxDurSec, locate the peak hit window and slice cleanly around it!
  let ffInputArgs: string[] = ["-i", cachedRaw];
  if (rawDurMs > maxDurSec * 1000 + 600 && !allowAmbience) {
    const scanWav = path.join(os.tmpdir(), `harmora-ov-scan-${Date.now()}.wav`);
    spawnSync("ffmpeg", ["-y", "-i", cachedRaw, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", scanWav], {
      encoding: "utf8",
    });
    if (fs.existsSync(scanWav)) {
      const peakMs = measureWavApexMs(scanWav);
      fs.rmSync(scanWav, { force: true });
      const startSec = Math.max(0, (peakMs - 220) / 1000);
      ffInputArgs = ["-ss", startSec.toFixed(3), "-t", maxDurSec.toFixed(3), "-i", cachedRaw];
    }
  }

  const stats = masterToVaultWav(ffInputArgs, outWav, {
    trimStartSilence: !allowAmbience,
    maxDurSec,
    targetMeanRmsDb: allowAmbience ? -24.5 : -20.5,
  });

  let cueName = outWav;
  if (!outDirFlag) {
    const skillCustom = path.join(skillDir, "assets", "sfx-custom");
    const rtCustom = path.join(runtimeDir, "public", "assets", "sfx-custom");
    fs.mkdirSync(skillCustom, { recursive: true });
    fs.mkdirSync(rtCustom, { recursive: true });
    fs.copyFileSync(outWav, path.join(skillCustom, `${slug}.wav`));
    fs.copyFileSync(outWav, path.join(rtCustom, `${slug}.wav`));
    cueName = `custom/${slug}`;
  }

  console.log(
    `[harmora:sfx] ✓ ${cueName} | ${stats.durationMs}ms | apex ${stats.apexMs}ms | rms ${stats.meanDb.toFixed(1)}dB | peak ${stats.peakDb.toFixed(1)}dB${stats.deHarshed ? " [de-harshed]" : ""} | openverse-cc0(${chosen.source}): "${chosen.title}"`
  );
}

// =========================================================================
// SUBCOMMAND: `harmora.mjs sfx balance --project <dir>`
// Loudness-balances every project SFX WAV to uniform perceptual RMS so no
// sustained horn, whistle, or ambience ever blasts louder than voice/foley!
// =========================================================================
function cmdBalanceProjectSfx(flags: Record<string, string | boolean>): void {
  const projFlag = getStringFlag(flags, "project");
  const dirFlag = getStringFlag(flags, "dir");
  const sfxDir = dirFlag
    ? path.resolve(dirFlag)
    : projFlag
      ? path.join(path.resolve(projFlag), "media", "sfx")
      : resolveCustomSfxDir();

  if (!fs.existsSync(sfxDir)) {
    console.log(`[harmora:sfx] No SFX folder found at ${sfxDir}`);
    return;
  }

  const wavs = fs
    .readdirSync(sfxDir)
    .filter((f) => /\.wav$/i.test(f) && !f.endsWith(".s1.wav") && !f.endsWith(".s2.wav"))
    .sort();

  if (wavs.length === 0) {
    console.log(`[harmora:sfx] No .wav files found in ${sfxDir}`);
    return;
  }

  console.log(`[harmora:sfx:balance] Auditing & RMS-balancing ${wavs.length} SFX clip(s) in ${sfxDir}...`);
  for (const file of wavs) {
    const full = path.join(sfxDir, file);
    const before = detectAudioLevels(full);
    const durMs = probeDurationMs(full);
    const lower = file.toLowerCase();
    const isAmbience = durMs >= 3600 || /\b(wind|rain|ocean|wave|rumble|ambience|room|hum|storm)\b/.test(lower);
    const isTonal = /\b(horn|foghorn|whistle|kettle|siren|alarm|scream|bell|drop|sub|boom|riser|cinematic)\b/.test(lower);
    const isShrill = /\b(whistle|kettle|siren|alarm|scream)\b/.test(lower);
    const targetRms = isAmbience ? -24.5 : isShrill ? -23.5 : isTonal ? -21.5 : -20.0;

    const tmpOut = `${full}.bal.wav`;
    const after = masterToVaultWav(["-i", full], tmpOut, {
      trimStartSilence: false,
      targetMeanRmsDb: targetRms,
      targetPeakDb: isTonal ? -4.5 : -2.0,
      tameHighs: isShrill,
    });
    fs.renameSync(tmpOut, full);
    console.log(
      `[harmora:sfx:balance]   ✓ ${file.padEnd(24)} rms ${before.meanDb.toFixed(1)} → ${after.meanDb.toFixed(1)} dB | peak ${before.peakDb.toFixed(1)} → ${after.peakDb.toFixed(1)} dB${after.deHarshed ? " [de-harshed]" : ""}`
    );
  }
}

async function cmdRebuildVault(rebuild: boolean): Promise<void> {
  const t0 = Date.now();
  const skillDir = resolveSkillDir();
  const runtimeDir = resolveRuntimeDir();
  const skillVaultDir = path.join(skillDir, "assets", "sfx-vault");
  const runtimeVaultDir = path.join(runtimeDir, "public", "assets", "sfx-vault");
  const skillCustomDir = path.join(skillDir, "assets", "sfx-custom");
  const runtimeCustomDir = path.join(runtimeDir, "public", "assets", "sfx-custom");

  fs.mkdirSync(skillVaultDir, { recursive: true });
  console.log(
    `[harmora:sfx-vault] Building/verifying ${VAULT_RECIPES.length} offline real-foley & earshot WAVs (rebuild=${rebuild})...`
  );

  const catalog: Array<{
    name: string;
    cue: string;
    category: string;
    description: string;
    durationMs: number;
    peakDb: number;
    apexMs: number;
    origin: string;
  }> = [];

  for (const recipe of VAULT_RECIPES) {
    const item = await buildOneVaultSound(recipe, skillVaultDir, rebuild);
    catalog.push({
      ...item,
      cue: `vault/${item.name}`,
    });
    console.log(
      `[harmora:sfx-vault]   ✓ vault/${item.name.padEnd(18)} ${String(item.durationMs).padStart(4)}ms | apex ${String(item.apexMs).padStart(4)}ms | peak ${item.peakDb.toFixed(1)} dB | ${item.origin}`
    );
  }

  fs.writeFileSync(
    path.join(skillVaultDir, "CATALOG.json"),
    JSON.stringify({ version: "2.0", count: catalog.length, sounds: catalog }, null, 2)
  );
  writeVaultApexModule(skillDir, runtimeDir, catalog);

  // Tier-B Pure-Code Physically-Modeled Velvet SFX Engine (31 mh-* + 10 upgraded legacy slots)
  // Generates 48kHz stereo WAVs, updates CATALOG.json with full spectral/stereo QA metrics,
  // and regenerates vaultApex.ts (VAULT_APEX_MS + VAULT_ROOT_HZ) with 0ms drift!
  const py = resolveVoicePythonOrNull();
  const synthEngine = path.join(skillDir, "scripts", "sfx-synth-engine.py");
  if (py && fs.existsSync(synthEngine)) {
    console.log(`[harmora:sfx-vault] Running 100% pure-code sfx-synth-engine.py (Miles Holden Velvet Tier)...`);
    const synthRes = spawnSync(
      py,
      [synthEngine, "--vault-dir", skillVaultDir, "--runtime-dir", runtimeDir],
      { stdio: "inherit" }
    );
    if (synthRes.status !== 0) {
      throw new Error(`sfx-synth-engine.py failed with exit code ${synthRes.status}`);
    }
  } else {
    console.warn(
      `[harmora:sfx-vault] Warning: voice-env Python or sfx-synth-engine.py not found; skipping pure-code velvet synth pass.`
    );
  }

  copyDir(skillVaultDir, runtimeVaultDir);

  const customSynced = syncCustomDropInSfx(skillCustomDir);
  if (customSynced.length > 0) {
    copyDir(skillCustomDir, runtimeCustomDir);
    console.log(
      `[harmora:sfx-vault] Synced ${customSynced.length} custom drop-in SFX from harmora-sfx/: ${customSynced
        .map((s) => `custom/${s}`)
        .join(", ")}`
    );
  }

  console.log(
    `[harmora:sfx-vault] Done in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${runtimeVaultDir} (${catalog.length} offline WAVs + VAULT_APEX_MS ready!)`
  );
}

function printSfxUsage(): void {
  console.log(`Harmora 3-Pillar Hybrid SFX Engine

Usage:
  node skills/harmora/scripts/harmora.mjs sfx [--rebuild]
      Build/sync 36-sound offline vault (Kenney CC0 + Earshot film whooshes), custom drop-ins, & VAULT_APEX_MS

  node skills/harmora/scripts/harmora.mjs sfx make "<description>" --name <slug> [--out <dir>] [--seed 1]
  node skills/harmora/scripts/harmora.mjs sfx make --id <earshot-bank-id> --name <slug> [--dur 0.7] [--apex 0.28] [--pitch E5] [--out <dir>]
      Render precision-timed CPU-only SFX via Earshot (922 designs + frame-aimed film bank)

  node skills/harmora/scripts/harmora.mjs sfx fetch "<query>" --name <slug> [--max-dur 3.5] [--pick 0] [--ambience] [--out <dir>]
      Fetch & permanently cache real human-recorded CC0 audio from Openverse (5M+ Freesound library, zero API keys)

  node skills/harmora/scripts/harmora.mjs sfx balance --project <dir>
      RMS loudness-balance & de-harsh every WAV in <project>/media/sfx/ so no horn, whistle, or ambience overpowers narration
`);
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const sub = positional[0];

  if (hasFlag(flags, "help") || hasFlag(flags, "h")) {
    printSfxUsage();
    return;
  }

  if (sub === "balance") {
    cmdBalanceProjectSfx(flags);
    return;
  }

  if (sub === "make") {
    const prompt = positional.slice(1).join(" ").trim() || getStringFlag(flags, "id") || "";
    if (!prompt) throw new Error('Usage: harmora.mjs sfx make "<description>" --name <slug>');
    cmdMake(prompt, flags);
    return;
  }

  if (sub === "fetch") {
    const query = positional.slice(1).join(" ").trim();
    if (!query) throw new Error('Usage: harmora.mjs sfx fetch "<query>" --name <slug>');
    await cmdFetchOpenverse(query, flags);
    return;
  }

  if (sub === "list") {
    const catPath = path.join(resolveSkillDir(), "assets", "sfx-vault", "CATALOG.json");
    if (!fs.existsSync(catPath)) {
      console.log("Vault not built yet. Run `harmora.mjs sfx` first.");
      return;
    }
    const cat = JSON.parse(fs.readFileSync(catPath, "utf8")) as {
      sounds: Array<{ cue: string; durationMs: number; apexMs: number; category: string }>;
    };
    for (const s of cat.sounds) {
      console.log(`  ${s.cue.padEnd(26)} | ${s.category.padEnd(10)} | ${String(s.durationMs).padStart(4)}ms | apex ${String(s.apexMs).padStart(4)}ms`);
    }
    return;
  }

  const rebuild = sub === "rebuild" || hasFlag(flags, "rebuild") || hasFlag(flags, "force");
  await cmdRebuildVault(rebuild);
}

main().catch((err) => {
  console.error("[harmora:sfx] Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});

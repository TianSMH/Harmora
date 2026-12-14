import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hasFlag, parseArgs, probeDurationMs, resolveRuntimeDir } from "./shared";

const USER_AGENT = "OdinVC/4.7 (Offline Real-Foley CC0 Vault Builder)";

interface VaultRecipe {
  name: string;
  category: "transition" | "impact" | "ui" | "foley" | "mechanical";
  description: string;
  source:
    | { type: "github"; repo: string; branch: string; file: string }
    | { type: "wikimedia"; queries: string[]; maxDurSec?: number; fallback?: VaultRecipe["source"] }
    | {
        type: "layered";
        inputs: Array<{ repo: string; branch: string; file: string }>;
        filterComplex: string;
        maxDurSec: number;
      }
    | { type: "lavfi"; filterComplex: string; maxDurSec: number };
  /** Extra FFmpeg audio filter applied before peak normalization & stereo 48kHz export */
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
    description: "Real DSLR / mechanical camera shutter snap",
    source: {
      type: "wikimedia",
      queries: ["camera shutter sound", "SLR camera shutter", "photo camera click"],
      maxDurSec: 0.9,
      fallback: { type: "github", ...KENNEY_UI2, file: "addons/kenney_ui_audio/switch15.wav" },
    },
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
        "aevalsrc='0.78*sin(2*PI*(92*exp(-t*4.5)+36)*t)*exp(-t*2.1)*(1-exp(-t*180))':s=48000:d=1.6[sub];" +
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
        "aevalsrc='0.9*sin(2*PI*(118*exp(-t*5.8)+34)*t)*exp(-t*1.85)*(1-exp(-t*220))+0.14*sin(2*PI*(236*exp(-t*5.8)+68)*t)*exp(-t*3.6)':s=48000:d=1.45[raw];" +
        "[raw]lowpass=f=240,aformat=channel_layouts=stereo,afade=t=out:st=1.15:d=0.3[out]",
      maxDurSec: 1.45,
    },
    trimStartSilence: false,
    maxDurSec: 1.45,
  },

  // =========================================================================
  // 3. TRANSITIONS, WHOOSHES, RISERS & REWIND (Sculpted Acoustic + Real Transients)
  // =========================================================================
  {
    name: "whoosh-fast",
    category: "transition",
    description: "Fast punchy camera pan / whip transition whoosh",
    source: {
      type: "lavfi",
      filterComplex:
        "anoisesrc=color=pink:sample_rate=48000:duration=0.48:seed=11[n];" +
        "[n]bandpass=f=950:width_type=q:w=0.9," +
        "volume='pow(sin(PI*min(1,t/0.46)),2.2)*1.8':eval=frame," +
        "aformat=channel_layouts=stereo,aecho=0.85:0.7:18:0.25,afade=t=out:st=0.38:d=0.1[out]",
      maxDurSec: 0.5,
    },
    trimStartSilence: false,
    maxDurSec: 0.5,
  },
  {
    name: "whoosh-deep",
    category: "transition",
    description: "Heavy cinematic low-end air swoosh for big scene transitions",
    source: {
      type: "lavfi",
      filterComplex:
        "anoisesrc=color=brown:sample_rate=48000:duration=0.85:seed=23[b];" +
        "anoisesrc=color=pink:sample_rate=48000:duration=0.85:seed=29[p];" +
        "[b]lowpass=f=360,volume='pow(sin(PI*min(1,t/0.82)),1.9)*2.4':eval=frame[bl];" +
        "[p]bandpass=f=1200:w=1.2,volume='pow(sin(PI*min(1,t/0.82)),2.8)*0.95':eval=frame[pl];" +
        "[bl][pl]amix=inputs=2:normalize=0,aformat=channel_layouts=stereo,aecho=0.85:0.75:24|48:0.28|0.14,afade=t=out:st=0.68:d=0.17[out]",
      maxDurSec: 0.85,
    },
    trimStartSilence: false,
    maxDurSec: 0.85,
  },
  {
    name: "whoosh-whip",
    category: "transition",
    description: "Razor-sharp whip-pan swoosh for fast TikTok/Reel cuts",
    source: {
      type: "layered",
      inputs: [{ ...KENNEY_UI, file: "addons/kenney_interface_sounds/scratch_001.wav" }],
      filterComplex:
        "anoisesrc=color=white:sample_rate=48000:duration=0.32:seed=41[w];" +
        "[w]bandpass=f=1850:width_type=q:w=1.3,volume='pow(sin(PI*min(1,t/0.30)),2.5)*1.5':eval=frame[air];" +
        "[0:a]aresample=48000,highpass=f=400,volume=0.55[snap];" +
        "[air][snap]amix=inputs=2:duration=first:normalize=0,aformat=channel_layouts=stereo,afade=t=out:st=0.24:d=0.08[out]",
      maxDurSec: 0.34,
    },
    trimStartSilence: false,
    maxDurSec: 0.34,
  },
  {
    name: "whoosh-air",
    category: "transition",
    description: "Soft airy brush swoosh for subtle text/card slides",
    source: {
      type: "lavfi",
      filterComplex:
        "anoisesrc=color=pink:sample_rate=48000:duration=0.55:seed=53[n];" +
        "[n]bandpass=f=2200:width_type=q:w=0.75,volume='pow(sin(PI*min(1,t/0.52)),2.0)*1.3':eval=frame," +
        "aformat=channel_layouts=stereo,afade=t=out:st=0.42:d=0.13[out]",
      maxDurSec: 0.56,
    },
    trimStartSilence: false,
    maxDurSec: 0.56,
  },
  {
    name: "riser-tension",
    category: "transition",
    description: "1.4s cinematic tension riser swelling right into a drop",
    source: {
      type: "lavfi",
      filterComplex:
        "anoisesrc=color=pink:sample_rate=48000:duration=1.45:seed=67[n];" +
        "aevalsrc='0.35*sin(2*PI*(110+420*pow(t/1.45,2.2))*t)+0.2*sin(2*PI*(165+630*pow(t/1.45,2.2))*t)':s=48000:d=1.45[tonal];" +
        "[n]bandpass=f=1500:w=0.8[nf];" +
        "[nf][tonal]amix=inputs=2:normalize=0,volume='pow(t/1.45,2.3)*1.7':eval=frame," +
        "aformat=channel_layouts=stereo,afade=t=in:st=0:d=0.12,afade=t=out:st=1.40:d=0.05[out]",
      maxDurSec: 1.46,
    },
    trimStartSilence: false,
    maxDurSec: 1.46,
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
        "aevalsrc='0.35*sin(2*PI*(320+1900*pow(t/0.72,1.7)+140*sin(2*PI*38*t))*t)*sin(PI*min(1,t/0.72))':s=48000:d=0.72[whir];" +
        "[0:a]aresample=48000,areverse,asetrate=48000*1.45,aresample=48000,volume=0.85[scr];" +
        "[whir][scr]amix=inputs=2:duration=first:normalize=0,bandpass=f=1800:w=0.65,aformat=channel_layouts=stereo,afade=t=out:st=0.64:d=0.08[out]",
      maxDurSec: 0.74,
    },
    trimStartSilence: false,
    maxDurSec: 0.74,
  },

  // =========================================================================
  // 4. DESTRUCTION, COMEDY & REAL FOLEY (Kenney + Wikimedia CC0)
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
    description: "Real recorded paper tear / rip",
    source: {
      type: "wikimedia",
      queries: ["paper tear sound", "ripping paper", "tearing paper sound"],
      maxDurSec: 1.2,
      fallback: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/scratch_004.wav" },
    },
    maxDurSec: 1.1,
  },
  {
    name: "paper-flip",
    category: "foley",
    description: "Crisp book / page turn rustle",
    source: {
      type: "wikimedia",
      queries: ["page turn sound", "paper flip sound", "turning page"],
      maxDurSec: 1.0,
      fallback: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/scroll_003.wav" },
    },
    maxDurSec: 0.9,
  },
  {
    name: "water-splash",
    category: "foley",
    description: "Clean liquid splash + wet droplet scatter (zero background speech)",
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
        "aevalsrc='0.7*sin(2*PI*(440*exp(-t*10)+195)*t)*exp(-t*12)*(1-exp(-t*400))':s=48000:d=0.45[h];" +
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
    description: "Real recorded cha-ching / cash register chime",
    source: {
      type: "wikimedia",
      queries: ["cash register sound", "cash register bell", "cha ching"],
      maxDurSec: 1.5,
      fallback: { type: "github", ...KENNEY_UI, file: "addons/kenney_interface_sounds/confirmation_004.wav" },
    },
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
      type: "wikimedia",
      queries: ["door slam sound", "door closing slam", "slamming door"],
      maxDurSec: 1.4,
      fallback: {
        type: "github",
        ...KENNEY_IMPACT,
        file: "addons/kenney impact sounds/impact_wood_heavy_003.ogg",
      },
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
  if (process.env.ODIN_VC_SKILL_DIR) return path.resolve(process.env.ODIN_VC_SKILL_DIR);
  return path.resolve(path.dirname(process.argv[1]), "..");
}

function resolveSourcesCacheDir(): string {
  return path.join(os.homedir(), ".cache", "odin-vc", "sfx-sources");
}

function resolveCustomSfxDir(): string {
  const skillDir = resolveSkillDir();
  return path.resolve(skillDir, "..", "..", "odin-vc-sfx");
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

async function fetchWikimediaCC0(queries: string[], cacheTag: string): Promise<string | null> {
  const cacheDir = path.join(resolveSourcesCacheDir(), "wikimedia");
  fs.mkdirSync(cacheDir, { recursive: true });
  const existing = fs
    .readdirSync(cacheDir)
    .find((f) => f.startsWith(`${cacheTag}.`) && fs.statSync(path.join(cacheDir, f)).size > 500);
  if (existing) return path.join(cacheDir, existing);

  for (const query of queries) {
    try {
      const apiUrl =
        "https://commons.wikimedia.org/w/api.php?" +
        new URLSearchParams({
          action: "query",
          format: "json",
          generator: "search",
          gsrnamespace: "6",
          gsrlimit: "8",
          gsrsearch: `${query} filetype:audio`,
          prop: "imageinfo",
          iiprop: "url|mime|size|extmetadata",
        }).toString();

      const res = await fetch(apiUrl, { headers: { "User-Agent": USER_AGENT } });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              imageinfo?: Array<{
                url?: string;
                mime?: string;
                size?: number;
                extmetadata?: { LicenseShortName?: { value?: string } };
              }>;
            }
          >;
        };
      };

      const pages = Object.values(data?.query?.pages ?? {});
      const candidates: Array<{ url: string; size: number; isCC0: boolean }> = [];
      for (const p of pages) {
        const info = p.imageinfo?.[0];
        if (!info?.url) continue;
        const mime = String(info.mime ?? "").toLowerCase();
        if (!mime.startsWith("audio/") && !/\.(wav|ogg|oga|flac|mp3)$/i.test(info.url)) continue;
        if (typeof info.size === "number" && (info.size < 2000 || info.size > 4_000_000)) continue;
        const lic = String(info.extmetadata?.LicenseShortName?.value ?? "").toLowerCase();
        const isCC0 = lic.includes("cc0") || lic.includes("public domain") || lic === "pd";
        const isAllowed = isCC0 || lic.includes("cc by") || lic.includes("cc-by");
        if (!isAllowed) continue;
        candidates.push({ url: info.url, size: info.size ?? 999999, isCC0 });
      }

      candidates.sort((a, b) => {
        if (a.isCC0 !== b.isCC0) return a.isCC0 ? -1 : 1;
        return a.size - b.size;
      });

      for (const cand of candidates.slice(0, 2)) {
        const ext = path.extname(new URL(cand.url).pathname) || ".ogg";
        const dest = path.join(cacheDir, `${cacheTag}${ext}`);
        try {
          await downloadFile(cand.url, dest);
          const dur = probeDurationMs(dest);
          if (dur >= 80) return dest;
          fs.rmSync(dest, { force: true });
        } catch {
          fs.rmSync(dest, { force: true });
        }
      }
    } catch {
      // Try next query
    }
  }
  return null;
}

function detectPeakDb(audioPath: string): number {
  const res = spawnSync("ffmpeg", ["-i", audioPath, "-af", "volumedetect", "-f", "null", "-"], {
    encoding: "utf8",
  });
  const m = (res.stderr || "").match(/max_volume:\s*([-\d.]+)\s*dB/i);
  return m ? parseFloat(m[1]) : -1.5;
}

function masterToVaultWav(
  ffmpegArgs: string[],
  outWav: string,
  options: { maxDurSec?: number; trimStartSilence?: boolean; postFilter?: string }
): { durationMs: number; peakDb: number } {
  fs.mkdirSync(path.dirname(outWav), { recursive: true });
  const stage1 = `${outWav}.s1.wav`;

  const res1 = spawnSync("ffmpeg", ["-y", ...ffmpegArgs, "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", stage1], {
    encoding: "utf8",
  });
  if (res1.status !== 0 || !fs.existsSync(stage1)) {
    throw new Error(`FFmpeg stage 1 failed for ${path.basename(outWav)}:\n${res1.stderr}`);
  }

  // Stage 2: Trim dead leading silence, optional postFilter, cap length, peak-normalize cleanly to -1.5 dBFS
  const trimChain: string[] = [];
  if (options.trimStartSilence !== false) {
    trimChain.push("silenceremove=start_periods=1:start_duration=0.004:start_threshold=-45dB");
  }
  if (options.postFilter) {
    trimChain.push(options.postFilter);
  }
  if (options.maxDurSec) {
    const fadeStart = Math.max(0.05, options.maxDurSec - 0.08).toFixed(3);
    trimChain.push(`atrim=0:${options.maxDurSec.toFixed(3)}`);
    trimChain.push(`afade=t=out:st=${fadeStart}:d=0.08`);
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

  // Peak normalize to -1.5 dBFS cleanly (no pumping, preserves crisp real transients!)
  const rawPeak = detectPeakDb(stage2);
  const targetPeak = -1.5;
  const gainDb = Number.isFinite(rawPeak) ? Math.max(-18, Math.min(24, targetPeak - rawPeak)) : 0;

  const res3 = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      stage2,
      "-af",
      `volume=${gainDb.toFixed(2)}dB,alimiter=limit=0.89:attack=2:release=40`,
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

  return {
    durationMs: probeDurationMs(outWav),
    peakDb: detectPeakDb(outWav),
  };
}

async function buildOneVaultSound(
  recipe: VaultRecipe,
  vaultDir: string,
  rebuild: boolean
): Promise<{ name: string; category: string; description: string; durationMs: number; peakDb: number; origin: string }> {
  const outWav = path.join(vaultDir, `${recipe.name}.wav`);
  if (!rebuild && fs.existsSync(outWav) && fs.statSync(outWav).size > 1000) {
    return {
      name: recipe.name,
      category: recipe.category,
      description: recipe.description,
      durationMs: probeDurationMs(outWav),
      peakDb: detectPeakDb(outWav),
      origin: "cached",
    };
  }

  const src = recipe.source;
  let origin = "cc0";
  let stats: { durationMs: number; peakDb: number };

  if (src.type === "github") {
    const localFile = await fetchGithubAsset(src.repo, src.branch, src.file);
    origin = `kenney-cc0:${path.basename(src.file)}`;
    stats = masterToVaultWav(["-i", localFile], outWav, {
      maxDurSec: recipe.maxDurSec,
      trimStartSilence: recipe.trimStartSilence,
      postFilter: recipe.postFilter,
    });
  } else if (src.type === "wikimedia") {
    const localFile = await fetchWikimediaCC0(src.queries, recipe.name);
    if (localFile) {
      origin = `wikimedia-cc0:${path.basename(localFile)}`;
      stats = masterToVaultWav(["-i", localFile], outWav, {
        maxDurSec: recipe.maxDurSec ?? src.maxDurSec,
        trimStartSilence: recipe.trimStartSilence,
        postFilter: recipe.postFilter,
      });
    } else if (src.fallback && src.fallback.type === "github") {
      const fb = await fetchGithubAsset(src.fallback.repo, src.fallback.branch, src.fallback.file);
      origin = `kenney-cc0-fallback:${path.basename(src.fallback.file)}`;
      stats = masterToVaultWav(["-i", fb], outWav, {
        maxDurSec: recipe.maxDurSec,
        trimStartSilence: recipe.trimStartSilence,
        postFilter: recipe.postFilter,
      });
    } else {
      throw new Error(`No Wikimedia CC0 audio found and no fallback for ${recipe.name}`);
    }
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
  } else {
    origin = "sculpted-acoustic";
    stats = masterToVaultWav(["-filter_complex", src.filterComplex, "-map", "[out]"], outWav, {
      maxDurSec: recipe.maxDurSec ?? src.maxDurSec,
      trimStartSilence: recipe.trimStartSilence,
      postFilter: recipe.postFilter,
    });
  }

  return {
    name: recipe.name,
    category: recipe.category,
    description: recipe.description,
    durationMs: stats.durationMs,
    peakDb: stats.peakDb,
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
    const slug = path
      .basename(entry.name, path.extname(entry.name))
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!slug) continue;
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

async function main() {
  const t0 = Date.now();
  const { flags } = parseArgs(process.argv.slice(2));
  const rebuild = hasFlag(flags, "rebuild") || hasFlag(flags, "force");

  const skillDir = resolveSkillDir();
  const runtimeDir = resolveRuntimeDir();
  const skillVaultDir = path.join(skillDir, "assets", "sfx-vault");
  const runtimeVaultDir = path.join(runtimeDir, "public", "assets", "sfx-vault");
  const skillCustomDir = path.join(skillDir, "assets", "sfx-custom");
  const runtimeCustomDir = path.join(runtimeDir, "public", "assets", "sfx-custom");

  fs.mkdirSync(skillVaultDir, { recursive: true });
  console.log(
    `[odin-vc:sfx-vault] Building/verifying ${VAULT_RECIPES.length} offline real-foley WAVs (rebuild=${rebuild})...`
  );

  const catalog: Array<{
    name: string;
    cue: string;
    category: string;
    description: string;
    durationMs: number;
    peakDb: number;
    origin: string;
  }> = [];

  for (const recipe of VAULT_RECIPES) {
    const item = await buildOneVaultSound(recipe, skillVaultDir, rebuild);
    catalog.push({
      ...item,
      cue: `vault/${item.name}`,
    });
    console.log(
      `[odin-vc:sfx-vault]   ✓ vault/${item.name.padEnd(18)} ${String(item.durationMs).padStart(4)}ms | peak ${item.peakDb.toFixed(1)} dB | ${item.origin}`
    );
  }

  fs.writeFileSync(
    path.join(skillVaultDir, "CATALOG.json"),
    JSON.stringify({ version: "1.0", count: catalog.length, sounds: catalog }, null, 2)
  );

  copyDir(skillVaultDir, runtimeVaultDir);

  const customSynced = syncCustomDropInSfx(skillCustomDir);
  if (customSynced.length > 0) {
    copyDir(skillCustomDir, runtimeCustomDir);
    console.log(
      `[odin-vc:sfx-vault] Synced ${customSynced.length} custom drop-in SFX from odin-vc-sfx/: ${customSynced
        .map((s) => `custom/${s}`)
        .join(", ")}`
    );
  }

  console.log(
    `[odin-vc:sfx-vault] Done in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${runtimeVaultDir} (${catalog.length} offline real-foley WAVs ready!)`
  );
}

main().catch((err) => {
  console.error("[odin-vc:sfx-vault] Error:", err);
  process.exit(1);
});

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getStringFlag, hasFlag, parseArgs, resolveProjectDir } from "./shared";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_MOODS = ["kinetic-pulse", "velvet-focus", "cinema-swell"] as const;
type BgmMood = (typeof VALID_MOODS)[number];

function printUsage(): void {
  console.log(`Harmora Pure-Code Studio Music Engine v2 (48kHz Multi-Stem Narrative Composer)

Usage:
  node skills/harmora/scripts/harmora.mjs bgm generate --project <dir> [options]
  node skills/harmora/scripts/harmora.mjs bgm generate --out <dir> [options]
  node skills/harmora/scripts/harmora.mjs bgm list

Moods (100% pure-code, 6-section narrative form, Disney/Neo-Soul harmony, zero stock):
  kinetic-pulse  (DEFAULT) 120 BPM, F minor — Indie-Funk / Nu-Disco w/ Karplus-Strong Guitar & Bass Glissandos
  velvet-focus   92 BPM,  C major — Ambient Glass, Felt Piano, Bowed Chamber Cello & iv(add9) Heart-Pull
  cinema-swell   78 BPM,  D minor — Expansive Chamber Strings, Reverse-Piano Lift & Major-9th Sunrise

Options:
  --mood <name>        kinetic-pulse | velvet-focus | cinema-swell (default: kinetic-pulse)
  --project <dir>      Project directory (writes bgm.wav, bgm-meta.json, and bgm/* stems)
  --out <dir>          Explicit output directory (alternative to --project)
  --duration <sec>     Target duration in seconds (default: auto from timing.json or mood form)
  --bpm <n>            Override BPM (e.g. 120, 92, 78)
  --key <str>          Musical key (e.g. "F minor", "A minor", "C major", "D minor")
  --seed <n>           Deterministic RNG seed (default: 42)
  --timeline <file>    Optional timing.json path for film-score speech-pause call-and-response v2
  --loop               Force seamless loop mode even if project timing.json has spoken words
`);
}

function resolveVoicePython(): string {
  const envDir =
    process.env.HARMORA_VOICE_ENV && process.env.HARMORA_VOICE_ENV.trim().length > 0
      ? path.resolve(process.env.HARMORA_VOICE_ENV)
      : path.join(os.homedir(), ".cache", "harmora", "voice-env");
  const py =
    process.platform === "win32"
      ? path.join(envDir, "Scripts", "python.exe")
      : path.join(envDir, "bin", "python");
  if (!fs.existsSync(py)) {
    throw new Error(
      `Harmora Python audio environment not found at ${py}. Run \`node skills/harmora/scripts/harmora.mjs voice setup\` first.`
    );
  }
  return py;
}

function resolveBgmEngineScript(): string {
  const candidates = [
    path.join(__dirname, "bgm-engine.py"),
    process.env.HARMORA_SKILL_DIR
      ? path.join(process.env.HARMORA_SKILL_DIR, "scripts", "bgm-engine.py")
      : "",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(`bgm-engine.py not found in ${candidates.join(" or ")}`);
  }
  return found;
}

function normalizeMood(raw?: string): BgmMood {
  const clean = (raw || "kinetic-pulse").trim().toLowerCase().replace(/[_\s]+/g, "-");
  if ((VALID_MOODS as readonly string[]).includes(clean)) {
    return clean as BgmMood;
  }
  if (clean === "kinetic" || clean === "pulse" || clean === "funk" || clean === "milesholden") {
    return "kinetic-pulse";
  }
  if (clean === "velvet" || clean === "focus" || clean === "ambient" || clean === "lofi") {
    return "velvet-focus";
  }
  if (clean === "cinema" || clean === "swell" || clean === "emotional" || clean === "story") {
    return "cinema-swell";
  }
  throw new Error(`Unknown --mood "${raw}". Valid moods: ${VALID_MOODS.join(", ")}`);
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const sub = (positional[0] || "generate").toLowerCase();

  if (hasFlag(flags, "help") || hasFlag(flags, "h")) {
    printUsage();
    return;
  }

  if (sub === "list") {
    console.log(`Harmora Pure-Code Studio BGM Moods:
  1. kinetic-pulse  | 120 BPM | F minor | Apple-Keynote Indie-Funk / Nu-Disco Velvet Groove (DEFAULT)
  2. velvet-focus   |  92 BPM | C major | Soothing Ambient Glass / Warm Felt Piano & Rhodes maj9
  3. cinema-swell   |  78 BPM | D minor | Expansive Emotional Analog Swells & Wide Vocal Pocket`);
    return;
  }

  if (sub !== "generate" && sub !== "gen" && sub !== "compose") {
    throw new Error(`Unknown bgm subcommand "${sub}". Use \`bgm generate\` or \`bgm list\`.`);
  }

  const py = resolveVoicePython();
  const engineScript = resolveBgmEngineScript();
  const mood = normalizeMood(getStringFlag(flags, "mood"));
  const bpm = getStringFlag(flags, "bpm");
  const key = getStringFlag(flags, "key");
  const seed = getStringFlag(flags, "seed") || "42";
  const durationFlag = getStringFlag(flags, "duration");
  const outFlag = getStringFlag(flags, "out");
  const timelineFlag = getStringFlag(flags, "timeline");

  let projectDir: string | null = null;
  let outDir: string;
  if (outFlag) {
    outDir = path.resolve(outFlag);
  } else {
    projectDir = resolveProjectDir(flags);
    outDir = path.join(projectDir, "bgm");
  }

  fs.mkdirSync(outDir, { recursive: true });

  // Auto-detect project timing.json for duration & film-score call-and-response when voiced
  const forceLoop = hasFlag(flags, "loop");
  let resolvedTimeline = timelineFlag ? path.resolve(timelineFlag) : "";
  let resolvedDuration = durationFlag || "";
  if (projectDir && !resolvedTimeline) {
    const candidateTiming = path.join(projectDir, "timing.json");
    if (fs.existsSync(candidateTiming)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(candidateTiming, "utf8")) as {
          totalDurationMs?: number;
          provider?: string;
          words?: Array<unknown>;
        };
        if (!resolvedDuration && parsed.totalDurationMs && parsed.totalDurationMs > 0) {
          resolvedDuration = (parsed.totalDurationMs / 1000).toFixed(3);
        }
        if (
          !forceLoop &&
          parsed.provider !== "silent" &&
          Array.isArray(parsed.words) &&
          parsed.words.length > 0
        ) {
          resolvedTimeline = candidateTiming;
        }
      } catch {
        // Ignore malformed timing.json and let bgm-engine use default form length
      }
    }
  }

  const args = [engineScript, "--mood", mood, "--seed", seed, "--out", outDir];
  if (resolvedDuration) args.push("--duration", resolvedDuration);
  if (bpm) args.push("--bpm", bpm);
  if (key) args.push("--key", key);
  if (resolvedTimeline) args.push("--timeline", resolvedTimeline);

  console.log(
    `[harmora:bgm] Composing pure-code "${mood}" 48kHz multi-stem bed -> ${outDir}...`
  );
  const res = spawnSync(py, args, { stdio: "inherit" });
  if (res.status !== 0) {
    throw new Error(`bgm-engine.py exited with status ${res.status}`);
  }

  // If targeting a project folder, mirror master bgm.wav & bgm-meta.json to project root for instant plug-and-play
  if (projectDir) {
    const stemMaster = path.join(outDir, "bgm.wav");
    const stemMeta = path.join(outDir, "bgm-meta.json");
    if (fs.existsSync(stemMaster)) {
      fs.copyFileSync(stemMaster, path.join(projectDir, "bgm.wav"));
    }
    if (fs.existsSync(stemMeta)) {
      fs.copyFileSync(stemMeta, path.join(projectDir, "bgm-meta.json"));
    }
    console.log(
      `[harmora:bgm] Ready in project: bgm.wav + bgm-meta.json + bgm/{pad,bass,groove,spark,muffled}.wav`
    );
  }
}

main().catch((err) => {
  console.error("[harmora:bgm] Error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});

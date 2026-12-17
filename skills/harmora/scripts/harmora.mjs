import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SKILL_DIR, ensureRuntime } from "./setup-runtime.mjs";

const __filename = fileURLToPath(import.meta.url);

function printUsage() {
  console.log(`Harmora CLI

Usage:
  node skills/harmora/scripts/harmora.mjs <command> [options]

Commands:
  setup     Install/sync the cached Remotion runtime, Chromium, & audio assets
  voice     Manage personal local F5-TTS voice profiles (setup, add, list, default, test)
  ref       Ingest a reference video/URL (yt-dlp + FFmpeg cuts/beats) for reference imitation
  sfx       Build/sync offline real-foley vault, custom drop-in SFX, & BGM stems
  bgm       Compose 100% pure-code 48kHz multi-stem BGM (kinetic-pulse, velvet-focus, cinema-swell)
  blender   Headless Blender 5.x GPU Cinema Engine (status, qa contact-sheet, render MP4 shots)
  media     Fetch images, video clips, or commentary from the web
  tts       Synthesize per-scene narration + word timestamps -> narration.mp3 & timing.json
  qa        Run tsc, audio sync checks, and export keyframe JPEGs, bridge strips & contact sheets
  render    Render final H.264/AAC MP4 (16:9 or 9:16, 30/60fps, --draft, --master)
`);
}

const [, , command, ...rest] = process.argv;

if (!command || command === "--help" || command === "-h") {
  printUsage();
  process.exit(0);
}

function parseFlagValue(args, flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

if (command === "setup") {
  const runtimeDir = ensureRuntime({
    cacheDir: parseFlagValue(rest, "--cache-dir"),
    forceInstall: rest.includes("--force"),
    skipBrowser: rest.includes("--skip-browser"),
  });
  console.log(`[harmora] Setup complete: ${runtimeDir}`);
  process.exit(0);
}

if (command === "sfx") {
  const firstArg = rest[0];
  const isSubcommand = firstArg && !firstArg.startsWith("--") && firstArg !== "rebuild";
  const runtimeDir = ensureRuntime({
    cacheDir: parseFlagValue(rest, "--cache-dir"),
    forceSfx: !isSubcommand,
    skipBrowser: true,
    quiet: Boolean(isSubcommand),
  });
  const tsxCli = path.join(runtimeDir, "node_modules", "tsx", "dist", "cli.mjs");
  const vaultScript = path.join(runtimeDir, "scripts", "sfx-vault.ts");
  const res = spawnSync(process.execPath, [tsxCli, vaultScript, ...rest], {
    cwd: process.cwd(),
    stdio: "inherit",
    env: {
      ...process.env,
      HARMORA_RUNTIME_DIR: runtimeDir,
      HARMORA_SKILL_DIR: SKILL_DIR,
    },
  });
  process.exit(res.status ?? 1);
}

const allowed = new Set(["voice", "ref", "media", "tts", "qa", "render", "blender", "bgm"]);
if (!allowed.has(command)) {
  console.error(`[harmora] Unknown command: ${command}`);
  printUsage();
  process.exit(1);
}

const runtimeDir = ensureRuntime({
  cacheDir: parseFlagValue(rest, "--cache-dir"),
  skipBrowser:
    command === "voice" ||
    command === "ref" ||
    command === "tts" ||
    command === "media" ||
    command === "blender" ||
    command === "bgm",
  quiet: true,
});

const tsxCli = path.join(runtimeDir, "node_modules", "tsx", "dist", "cli.mjs");
const targetScript = path.join(runtimeDir, "scripts", `${command}.ts`);

const res = spawnSync(process.execPath, [tsxCli, targetScript, ...rest], {
  cwd: process.cwd(),
  stdio: "inherit",
  env: {
    ...process.env,
    HARMORA_RUNTIME_DIR: runtimeDir,
    HARMORA_SKILL_DIR: SKILL_DIR,
  },
});

process.exit(res.status ?? 1);

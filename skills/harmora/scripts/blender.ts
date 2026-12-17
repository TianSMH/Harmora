import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getStringFlag, hasFlag, parseArgs } from "./shared";

/**
 * Harmora Universal Headless Blender 5.x Cinema CLI (`harmora.mjs blender ...`)
 * ----------------------------------------------------------------------------
 * Token-efficient GPU pipeline:
 *  - `status` : Locate local Blender binary & check version/Poly Haven cache
 *  - `qa`     : Render keyframe stills via `<project>/blender_scene.py --mode qa`
 *               and tile ALL stills into ONE compact contact sheet (`qa-blender-sheet.jpg`)
 *  - `render` : Render shot MP4 clips via `<project>/blender_scene.py --mode render`
 *               into `<project>/media/shots/` for fast Remotion audio/caption compositing
 */

export function findBlenderBinary(): string | null {
  if (process.env.HARMORA_BLENDER && fs.existsSync(process.env.HARMORA_BLENDER)) {
    return process.env.HARMORA_BLENDER;
  }

  const candidates: string[] = [];
  if (process.platform === "win32") {
    const roots = ["C:\\Program Files\\Blender Foundation", "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Blender"];
    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          const exe = path.join(root, entry.name, "blender.exe");
          if (fs.existsSync(exe)) candidates.push(exe);
        } else if (entry.name.toLowerCase() === "blender.exe") {
          candidates.push(path.join(root, entry.name));
        }
      }
    }
    // Prefer newest version (sorted descending, e.g. Blender 5.3 over Blender 4.2)
    candidates.sort().reverse();
    if (candidates.length > 0) return candidates[0];
  } else if (process.platform === "darwin") {
    const mac = "/Applications/Blender.app/Contents/MacOS/Blender";
    if (fs.existsSync(mac)) return mac;
  }

  const which = spawnSync(process.platform === "win32" ? "where.exe" : "which", ["blender"], {
    encoding: "utf8",
  });
  if (which.status === 0 && which.stdout.trim()) {
    const first = which.stdout.trim().split(/\r?\n/)[0].trim();
    if (fs.existsSync(first)) return first;
  }
  return null;
}

function resolveSkillDir(): string {
  if (process.env.HARMORA_SKILL_DIR && fs.existsSync(process.env.HARMORA_SKILL_DIR)) {
    return path.resolve(process.env.HARMORA_SKILL_DIR);
  }
  return path.resolve(path.dirname(process.argv[1] || "."), "..");
}

function tileStillsIntoSheet(pngFiles: string[], outSheet: string): void {
  if (pngFiles.length === 0) return;
  const cols = pngFiles.length <= 3 ? pngFiles.length : pngFiles.length <= 8 ? 4 : 4;
  const rows = Math.ceil(pngFiles.length / cols);

  const inputs: string[] = [];
  const scaleFilters: string[] = [];
  for (let i = 0; i < pngFiles.length; i++) {
    inputs.push("-i", pngFiles[i]);
    scaleFilters.push(`[${i}:v]scale=480:-2[s${i}]`);
  }
  const concatIn = pngFiles.map((_, i) => `[s${i}]`).join("");
  const filterComplex = `${scaleFilters.join(";")};${concatIn}concat=n=${pngFiles.length}:v=1:a=0,tile=${cols}x${rows}:padding=8:color=0x0b101d[out]`;

  const res = spawnSync(
    "ffmpeg",
    ["-y", ...inputs, "-filter_complex", filterComplex, "-map", "[out]", "-frames:v", "1", "-q:v", "3", outSheet],
    { encoding: "utf8" }
  );
  if (res.status !== 0) {
    console.warn(`[harmora:blender] Warning: contact-sheet tiling failed:\n${res.stderr}`);
  }
}

function printUsage(): void {
  console.log(`Harmora Universal Blender Cinema Engine

Usage:
  node skills/harmora/scripts/harmora.mjs blender status
      Check local Blender installation, version, and cached Poly Haven assets

  node skills/harmora/scripts/harmora.mjs blender qa --project <dir> [--shots 01,06,08] [--samples 24]
      Render keyframe PNG stills from <project>/blender_scene.py and tile into ONE qa-blender-sheet.jpg

  node skills/harmora/scripts/harmora.mjs blender render --project <dir> [--shots 01,02] [--samples 24]
      Render full per-shot H.264 MP4 clips into <project>/media/shots/ via headless GPU EEVEE Next
`);
}

function main(): void {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const sub = positional[0] || "status";

  if (hasFlag(flags, "help") || hasFlag(flags, "h")) {
    printUsage();
    return;
  }

  const blenderExe = findBlenderBinary();
  if (!blenderExe) {
    throw new Error(
      "Blender not found. Install Blender 4.2+/5.x or set HARMORA_BLENDER=/path/to/blender."
    );
  }

  if (sub === "status") {
    const ver = spawnSync(blenderExe, ["--version"], { encoding: "utf8" });
    const firstLine = (ver.stdout || "").split(/\r?\n/)[0]?.trim() || "unknown";
    const phDir = path.join(os.homedir(), ".cache", "harmora", "polyhaven");
    console.log(`[harmora:blender] Binary:     ${blenderExe}`);
    console.log(`[harmora:blender] Version:    ${firstLine}`);
    console.log(`[harmora:blender] Core lib:   ${path.join(resolveSkillDir(), "blender-core", "harmora_blender.py")}`);
    console.log(`[harmora:blender] PolyHaven:  ${phDir} (${fs.existsSync(phDir) ? "ready" : "empty — auto-caches on first use"})`);
    return;
  }

  if (sub !== "qa" && sub !== "render") {
    throw new Error(`Unknown blender subcommand "${sub}". Use: status | qa | render`);
  }

  const projFlag = getStringFlag(flags, "project");
  if (!projFlag) {
    throw new Error(`Missing --project <dir>. Usage: harmora.mjs blender ${sub} --project "./harmora-output/<slug>"`);
  }
  const projectDir = path.resolve(projFlag);
  const scenePy = path.resolve(getStringFlag(flags, "script") || path.join(projectDir, "blender_scene.py"));
  if (!fs.existsSync(scenePy)) {
    throw new Error(`Missing Blender scene script: ${scenePy}`);
  }

  const samples = getStringFlag(flags, "samples") || (sub === "qa" ? "24" : "20");
  const shots = getStringFlag(flags, "shots") || "";
  const skillDir = resolveSkillDir();
  const coreDir = path.join(skillDir, "blender-core");
  const stylesDir = path.resolve(process.cwd(), "harmora-styles");

  const extraArgs = ["--", "--mode", sub, "--project", projectDir, "--samples", samples];
  if (shots) extraArgs.push("--shots", shots);

  const t0 = Date.now();
  console.log(`[harmora:blender] Running ${sub.toUpperCase()} (${path.basename(scenePy)}, samples=${samples}${shots ? `, shots=${shots}` : ""})...`);

  const pyPathParts = [coreDir, stylesDir, process.env.PYTHONPATH || ""].filter(Boolean);
  const res = spawnSync(
    blenderExe,
    ["--background", "--factory-startup", "--python", scenePy, ...extraArgs],
    {
      cwd: projectDir,
      stdio: "inherit",
      env: {
        ...process.env,
        PYTHONUNBUFFERED: "1",
        PYTHONPATH: pyPathParts.join(path.delimiter),
        HARMORA_BLENDER_CORE: coreDir,
        HARMORA_STYLES_DIR: stylesDir,
      },
    }
  );

  if (res.status !== 0) {
    throw new Error(`Blender exited with code ${res.status}`);
  }

  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);

  if (sub === "qa") {
    const qaDir = path.join(projectDir, "blender-qa");
    if (fs.existsSync(qaDir)) {
      const pngs = fs
        .readdirSync(qaDir)
        .filter((f) => /\.png$/i.test(f))
        .sort()
        .map((f) => path.join(qaDir, f));
      if (pngs.length > 0) {
        const sheetPath = path.join(qaDir, "qa-blender-sheet.jpg");
        tileStillsIntoSheet(pngs, sheetPath);
        console.log(`[harmora:blender] QA complete in ${elapsedSec}s -> ${pngs.length} still(s) tiled into ${sheetPath}`);
      }
    }
  } else {
    const shotsDir = path.join(projectDir, "media", "shots");
    const mp4Count = fs.existsSync(shotsDir)
      ? fs.readdirSync(shotsDir).filter((f) => /\.mp4$/i.test(f)).length
      : 0;
    console.log(`[harmora:blender] Render complete in ${elapsedSec}s -> ${mp4Count} MP4 shot(s) in ${shotsDir}`);
  }
}

try {
  main();
} catch (err) {
  console.error("[harmora:blender] Error:", err instanceof Error ? err.message : err);
  process.exit(1);
}

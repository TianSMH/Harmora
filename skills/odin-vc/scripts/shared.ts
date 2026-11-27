import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function parseArgs(argv: string[]): {
  flags: Record<string, string | boolean>;
  positional: string[];
} {
  const flags: Record<string, string | boolean> = {};
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }

  return { flags, positional };
}

export function getStringFlag(
  flags: Record<string, string | boolean>,
  key: string
): string | undefined {
  const v = flags[key];
  return typeof v === "string" ? v : undefined;
}

export function resolveRuntimeDir(explicit?: string): string {
  if (explicit && explicit.trim().length > 0) {
    return path.resolve(explicit);
  }
  if (process.env.ODIN_VC_RUNTIME_DIR && process.env.ODIN_VC_RUNTIME_DIR.trim().length > 0) {
    return path.resolve(process.env.ODIN_VC_RUNTIME_DIR);
  }
  if (process.env.ODIN_VC_CACHE_DIR && process.env.ODIN_VC_CACHE_DIR.trim().length > 0) {
    return path.resolve(process.env.ODIN_VC_CACHE_DIR);
  }
  return path.join(os.homedir(), ".cache", "odin-vc", "runtime");
}

export function resolveProjectDir(flags: Record<string, string | boolean>): string {
  const project = getStringFlag(flags, "project");
  if (!project) {
    throw new Error("Missing required --project <dir> argument.");
  }
  return path.resolve(project);
}

export function probeDurationMs(filePath: string): number {
  const res = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { encoding: "utf8" }
  );

  if (res.status !== 0) {
    throw new Error(`ffprobe failed for ${filePath}: ${res.stderr}`);
  }

  const sec = parseFloat(res.stdout.trim());
  if (Number.isNaN(sec) || sec <= 0) {
    throw new Error(`Invalid duration returned by ffprobe for ${filePath}: "${res.stdout}"`);
  }
  return Math.round(sec * 1000);
}

export function syncActiveProject(projectDir: string, runtimeDir: string): void {
  const videoSrc = path.join(projectDir, "Video.tsx");
  const timingSrc = path.join(projectDir, "timing.json");
  const narrationSrc = path.join(projectDir, "narration.mp3");
  const bgmSrc = path.join(projectDir, "bgm.mp3");

  if (!fs.existsSync(videoSrc)) {
    throw new Error(`Missing Video.tsx in ${projectDir}`);
  }
  if (!fs.existsSync(timingSrc)) {
    throw new Error(`Missing timing.json in ${projectDir}`);
  }
  if (!fs.existsSync(narrationSrc)) {
    throw new Error(`Missing narration.mp3 in ${projectDir}`);
  }

  const activeSrcDir = path.join(runtimeDir, "src", "active");
  const activePublicDir = path.join(runtimeDir, "public", "active");
  fs.mkdirSync(activeSrcDir, { recursive: true });
  fs.mkdirSync(activePublicDir, { recursive: true });

  fs.copyFileSync(videoSrc, path.join(activeSrcDir, "Video.tsx"));
  fs.copyFileSync(timingSrc, path.join(activeSrcDir, "timing.json"));
  fs.copyFileSync(narrationSrc, path.join(activePublicDir, "narration.mp3"));

  const destBgm = path.join(activePublicDir, "bgm.mp3");
  if (fs.existsSync(bgmSrc)) {
    fs.copyFileSync(bgmSrc, destBgm);
  } else if (fs.existsSync(destBgm)) {
    fs.unlinkSync(destBgm);
  }
}

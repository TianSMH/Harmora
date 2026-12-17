import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { scaleTiming } from "../src/core/timingUtils";
import type { TimingData, VideoFormat } from "../src/core/types";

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

export function hasFlag(
  flags: Record<string, string | boolean>,
  key: string
): boolean {
  return flags[key] === true || typeof flags[key] === "string";
}

export function resolveRuntimeDir(explicit?: string): string {
  if (explicit && explicit.trim().length > 0) {
    return path.resolve(explicit);
  }
  if (process.env.HARMORA_RUNTIME_DIR && process.env.HARMORA_RUNTIME_DIR.trim().length > 0) {
    return path.resolve(process.env.HARMORA_RUNTIME_DIR);
  }
  if (process.env.HARMORA_CACHE_DIR && process.env.HARMORA_CACHE_DIR.trim().length > 0) {
    return path.resolve(process.env.HARMORA_CACHE_DIR);
  }
  return path.join(os.homedir(), ".cache", "harmora", "runtime");
}

export function resolveProjectDir(flags: Record<string, string | boolean>): string {
  const project = getStringFlag(flags, "project");
  if (!project) {
    throw new Error("Missing required --project <dir> argument.");
  }
  return path.resolve(project);
}

export function resolveSlotName(projectDir: string): string {
  const base = path.basename(projectDir)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "default";
}

export function applyRenderOverrides(
  timing: TimingData,
  flags: Record<string, string | boolean>
): TimingData {
  const fpsStr = getStringFlag(flags, "fps");
  const formatStr = getStringFlag(flags, "format");
  const targetFps = fpsStr ? parseInt(fpsStr, 10) : undefined;
  const format: VideoFormat | undefined =
    formatStr === "9:16" || formatStr === "16:9" ? formatStr : undefined;

  return scaleTiming(
    timing,
    targetFps && !Number.isNaN(targetFps) ? targetFps : undefined,
    format
  );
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

function copyDirClean(src: string, dest: string): void {
  fs.rmSync(dest, { recursive: true, force: true });
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirClean(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function syncActiveProject(
  projectDir: string,
  runtimeDir: string
): {
  slot: string;
  entryPoint: string;
  tsconfigPath: string;
  syncedTiming: TimingData;
} {
  const videoSrc = path.join(projectDir, "Video.tsx");
  const timingSrc = path.join(projectDir, "timing.json");
  const narrationSrc = path.join(projectDir, "narration.mp3");
  const bgmMp3Src = path.join(projectDir, "bgm.mp3");
  const bgmWavSrc = path.join(projectDir, "bgm.wav");
  const bgmMetaSrc = path.join(projectDir, "bgm-meta.json");
  const bgmDirSrc = path.join(projectDir, "bgm");
  const mediaSrc = path.join(projectDir, "media");

  if (!fs.existsSync(videoSrc)) {
    throw new Error(`Missing Video.tsx in ${projectDir}`);
  }
  if (!fs.existsSync(timingSrc)) {
    throw new Error(`Missing timing.json in ${projectDir}`);
  }

  const rawTiming = JSON.parse(fs.readFileSync(timingSrc, "utf8")) as TimingData;
  const isSilent = rawTiming.provider === "silent";
  if (!isSilent && !fs.existsSync(narrationSrc)) {
    throw new Error(`Missing narration.mp3 in ${projectDir}`);
  }

  const slot = resolveSlotName(projectDir);
  const assetPrefix = `slots/${slot}`;
  const slotSrcDir = path.join(runtimeDir, "src", "slots", slot);
  const slotPublicDir = path.join(runtimeDir, "public", "slots", slot);
  fs.rmSync(slotSrcDir, { recursive: true, force: true });
  fs.mkdirSync(slotSrcDir, { recursive: true });
  fs.mkdirSync(slotPublicDir, { recursive: true });

  const syncedTiming: TimingData = {
    ...rawTiming,
    assetPrefix,
  };

  for (const entry of fs.readdirSync(projectDir, { withFileTypes: true })) {
    if (
      entry.isFile() &&
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !/^generate-.*\.ts$/i.test(entry.name)
    ) {
      fs.copyFileSync(
        path.join(projectDir, entry.name),
        path.join(slotSrcDir, entry.name)
      );
    }
  }
  fs.writeFileSync(path.join(slotSrcDir, "timing.json"), JSON.stringify(syncedTiming, null, 2));

  const rootTsx = `import { Composition } from "remotion";
import { Video } from "./Video";
import rawTiming from "./timing.json";
import type { TimingData } from "../../core/types";

const defaultTiming = rawTiming as TimingData;

export const RemotionRoot = () => {
  return (
    <Composition
      id="Harmora"
      component={Video}
      width={defaultTiming.width || 1920}
      height={defaultTiming.height || 1080}
      fps={defaultTiming.fps || 30}
      durationInFrames={Math.max(1, defaultTiming.totalFrames || 90)}
      defaultProps={{ timing: defaultTiming }}
      calculateMetadata={({ props }) => {
        const t = props?.timing ?? defaultTiming;
        return {
          width: t.width || 1920,
          height: t.height || 1080,
          fps: t.fps || 30,
          durationInFrames: Math.max(1, t.totalFrames || 90),
        };
      }}
    />
  );
};
`;
  const entryTs = `import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root";

registerRoot(RemotionRoot);
`;
  fs.writeFileSync(path.join(slotSrcDir, "Root.tsx"), rootTsx);
  const entryPoint = path.join(slotSrcDir, "entry.ts");
  fs.writeFileSync(entryPoint, entryTs);

  const tsconfigPath = path.join(runtimeDir, `tsconfig.${slot}.json`);
  const slotTsconfig = {
    extends: "./tsconfig.json",
    include: [
      "src/core/**/*.ts",
      "src/core/**/*.tsx",
      `src/slots/${slot}/**/*.ts`,
      `src/slots/${slot}/**/*.tsx`,
    ],
  };
  fs.writeFileSync(tsconfigPath, JSON.stringify(slotTsconfig, null, 2));

  const destNarration = path.join(slotPublicDir, "narration.mp3");
  if (fs.existsSync(narrationSrc)) {
    fs.copyFileSync(narrationSrc, destNarration);
  } else if (fs.existsSync(destNarration)) {
    fs.unlinkSync(destNarration);
  }

  const destBgmMp3 = path.join(slotPublicDir, "bgm.mp3");
  if (fs.existsSync(bgmMp3Src)) {
    fs.copyFileSync(bgmMp3Src, destBgmMp3);
  } else if (fs.existsSync(destBgmMp3)) {
    fs.unlinkSync(destBgmMp3);
  }

  const destBgmWav = path.join(slotPublicDir, "bgm.wav");
  if (fs.existsSync(bgmWavSrc)) {
    fs.copyFileSync(bgmWavSrc, destBgmWav);
  } else if (fs.existsSync(destBgmWav)) {
    fs.unlinkSync(destBgmWav);
  }

  const destBgmMeta = path.join(slotPublicDir, "bgm-meta.json");
  const destBgmMetaSrc = path.join(slotSrcDir, "bgm-meta.json");
  if (fs.existsSync(bgmMetaSrc)) {
    fs.copyFileSync(bgmMetaSrc, destBgmMeta);
    fs.copyFileSync(bgmMetaSrc, destBgmMetaSrc);
  } else {
    if (fs.existsSync(destBgmMeta)) fs.unlinkSync(destBgmMeta);
    if (fs.existsSync(destBgmMetaSrc)) fs.unlinkSync(destBgmMetaSrc);
  }

  // Copy vertical multi-stem bgm/ directory (pad.wav, bass.wav, groove.wav, spark.wav, muffled.wav, bgm-meta.json)
  copyDirClean(bgmDirSrc, path.join(slotPublicDir, "bgm"));

  copyDirClean(mediaSrc, path.join(slotPublicDir, "media"));

  return { slot, entryPoint, tsconfigPath, syncedTiming };
}

function collectFilesSorted(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesSorted(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results.sort();
}

function computeSlotBundleHash(runtimeDir: string, slot: string): string {
  const hash = crypto.createHash("sha256");

  const codeFiles = [
    path.join(runtimeDir, "package.json"),
    path.join(runtimeDir, "tsconfig.json"),
    path.join(runtimeDir, `tsconfig.${slot}.json`),
    path.join(runtimeDir, "remotion.config.ts"),
    ...collectFilesSorted(path.join(runtimeDir, "src", "core")),
    ...collectFilesSorted(path.join(runtimeDir, "src", "slots", slot)),
  ];

  for (const filePath of codeFiles) {
    if (fs.existsSync(filePath)) {
      hash.update(path.relative(runtimeDir, filePath));
      hash.update(fs.readFileSync(filePath));
    }
  }

  const publicFiles = [
    ...collectFilesSorted(path.join(runtimeDir, "public", "assets")),
    ...collectFilesSorted(path.join(runtimeDir, "public", "slots", slot)),
  ];

  for (const pubFile of publicFiles) {
    const stat = fs.statSync(pubFile);
    hash.update(path.relative(runtimeDir, pubFile));
    hash.update(`${stat.size}:${Math.round(stat.mtimeMs)}`);
  }

  return hash.digest("hex");
}

export async function getOrBuildBundle(
  runtimeDir: string,
  slot: string,
  entryPoint: string
): Promise<{
  serveUrl: string;
  cacheHit: boolean;
  bundleMs: number;
}> {
  const bundleCacheDir = path.join(runtimeDir, ".bundle-cache", slot);
  const hashFile = path.join(bundleCacheDir, ".bundle-hash.txt");
  const indexHtml = path.join(bundleCacheDir, "index.html");
  const nextHash = computeSlotBundleHash(runtimeDir, slot);

  if (fs.existsSync(hashFile) && fs.existsSync(indexHtml)) {
    const prevHash = fs.readFileSync(hashFile, "utf8").trim();
    if (prevHash === nextHash) {
      return { serveUrl: bundleCacheDir, cacheHit: true, bundleMs: 0 };
    }
  }

  const t0 = Date.now();
  fs.rmSync(bundleCacheDir, { recursive: true, force: true });
  fs.mkdirSync(bundleCacheDir, { recursive: true });

  const { bundle } = await import("@remotion/bundler");
  const serveUrl = await bundle({
    entryPoint,
    outDir: bundleCacheDir,
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        alias: {
          ...(config.resolve?.alias ?? {}),
          "@harmora/core": path.join(runtimeDir, "src", "core"),
        },
      },
    }),
  });

  fs.writeFileSync(hashFile, nextHash);
  return {
    serveUrl,
    cacheHit: false,
    bundleMs: Date.now() - t0,
  };
}

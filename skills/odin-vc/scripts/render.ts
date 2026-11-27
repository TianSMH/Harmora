import fs from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { TimingData } from "../src/core/types";
import {
  getStringFlag,
  parseArgs,
  resolveProjectDir,
  resolveRuntimeDir,
  syncActiveProject,
} from "./shared";

async function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  const projectDir = resolveProjectDir(flags);
  const runtimeDir = resolveRuntimeDir(getStringFlag(flags, "cache-dir"));
  const outFlag = getStringFlag(flags, "out");
  const crfFlag = getStringFlag(flags, "crf");
  const crf = crfFlag ? parseInt(crfFlag, 10) : 18;
  const outputLocation = outFlag
    ? path.resolve(outFlag)
    : path.join(projectDir, "output.mp4");

  process.chdir(runtimeDir);
  syncActiveProject(projectDir, runtimeDir);

  const timing = JSON.parse(
    fs.readFileSync(path.join(projectDir, "timing.json"), "utf8")
  ) as TimingData;

  fs.mkdirSync(path.dirname(outputLocation), { recursive: true });

  console.log("[odin-vc:render] Bundling Remotion composition...");
  const serveUrl = await bundle({
    entryPoint: path.join(runtimeDir, "src", "index.ts"),
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        alias: {
          ...(config.resolve?.alias ?? {}),
          "@odin/core": path.join(runtimeDir, "src", "core"),
        },
      },
    }),
  });

  const composition = await selectComposition({
    serveUrl,
    id: "OdinVC",
    inputProps: { timing },
  });

  let lastLoggedPct = -10;
  console.log(
    `[odin-vc:render] Rendering ${timing.width}x${timing.height} @ ${timing.fps}fps (${timing.totalFrames} frames)...`
  );

  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    audioCodec: "aac",
    crf: Number.isNaN(crf) ? 18 : crf,
    pixelFormat: "yuv420p",
    outputLocation,
    inputProps: { timing },
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct >= lastLoggedPct + 20 || pct === 100) {
        lastLoggedPct = pct;
        console.log(`[odin-vc:render] Progress: ${pct}%`);
      }
    },
  });

  const stat = fs.statSync(outputLocation);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
  console.log(
    `[odin-vc:render] Complete -> ${outputLocation} (${sizeMb} MB, ${(timing.totalDurationMs / 1000).toFixed(2)}s)`
  );
}

main().catch((err) => {
  console.error("[odin-vc:render] Error:", err);
  process.exit(1);
});

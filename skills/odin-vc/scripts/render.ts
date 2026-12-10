import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { TimingData } from "../src/core/types";
import {
  applyRenderOverrides,
  getOrBuildBundle,
  getStringFlag,
  hasFlag,
  parseArgs,
  resolveProjectDir,
  resolveRuntimeDir,
  syncActiveProject,
} from "./shared";

async function main() {
  const tStart = Date.now();
  const { flags } = parseArgs(process.argv.slice(2));
  const projectDir = resolveProjectDir(flags);
  const runtimeDir = resolveRuntimeDir(getStringFlag(flags, "cache-dir"));
  const outFlag = getStringFlag(flags, "out");
  const crfFlag = getStringFlag(flags, "crf");
  const isDraft = hasFlag(flags, "draft");
  const noHw = hasFlag(flags, "no-hw");
  const concFlag = getStringFlag(flags, "concurrency");

  const defaultConc = Math.max(4, Math.min(10, Math.round(os.cpus().length * 0.75)));
  const concurrency = concFlag ? Math.max(1, parseInt(concFlag, 10) || defaultConc) : defaultConc;
  const crf = crfFlag ? parseInt(crfFlag, 10) : isDraft ? 23 : 18;
  const scale = isDraft ? 0.5 : 1;
  const jpegQuality = isDraft ? 82 : 90;

  const outputLocation = outFlag
    ? path.resolve(outFlag)
    : path.join(projectDir, "output.mp4");

  process.chdir(runtimeDir);
  const { slot, entryPoint, syncedTiming } = syncActiveProject(projectDir, runtimeDir);

  const timing = applyRenderOverrides(syncedTiming, flags);

  fs.mkdirSync(path.dirname(outputLocation), { recursive: true });

  const { serveUrl, cacheHit, bundleMs } = await getOrBuildBundle(runtimeDir, slot, entryPoint);
  console.log(
    `[odin-vc:render] Bundle ready (${cacheHit ? "cache hit" : `${(bundleMs / 1000).toFixed(2)}s`}).`
  );

  const composition = await selectComposition({
    serveUrl,
    id: "OdinVC",
    inputProps: { timing },
  });

  const outW = Math.round(timing.width * scale);
  const outH = Math.round(timing.height * scale);
  console.log(
    `[odin-vc:render] Rendering ${outW}x${outH} @ ${timing.fps}fps (${timing.totalFrames} frames, concurrency=${concurrency}, draft=${isDraft})...`
  );

  const useExplicitCrf = Boolean(crfFlag);
  const tRender = Date.now();
  const runRender = async (useHardware: boolean) => {
    let lastLoggedPct = -10;
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      audioCodec: "aac",
      ...(useHardware && !useExplicitCrf
        ? { videoBitrate: isDraft ? "3500k" : "8000k" }
        : { crf: Number.isNaN(crf) ? 18 : crf }),
      pixelFormat: "yuv420p",
      imageFormat: "jpeg",
      jpegQuality,
      scale,
      concurrency,
      hardwareAcceleration: useHardware ? "if-possible" : "disable",
      chromiumOptions: { gl: "angle" },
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
  };

  if (noHw) {
    await runRender(false);
  } else {
    try {
      await runRender(true);
    } catch (err) {
      console.warn(
        `[odin-vc:render] Hardware-accelerated pass failed (${err instanceof Error ? err.message : String(err)}); retrying with software fallback...`
      );
      await runRender(false);
    }
  }

  const renderMs = Date.now() - tRender;
  const totalMs = Date.now() - tStart;
  const stat = fs.statSync(outputLocation);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);

  console.log(
    `[odin-vc:render] Complete -> ${outputLocation} (${sizeMb} MB, ${(timing.totalDurationMs / 1000).toFixed(2)}s)`
  );
  console.log(
    `[odin-vc:render] Timing: bundle=${(bundleMs / 1000).toFixed(2)}s (hit=${cacheHit}), render=${(renderMs / 1000).toFixed(2)}s, total=${(totalMs / 1000).toFixed(2)}s`
  );
}

main().catch((err) => {
  console.error("[odin-vc:render] Error:", err);
  process.exit(1);
});

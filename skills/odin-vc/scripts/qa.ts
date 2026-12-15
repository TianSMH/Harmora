import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import type { TimingData } from "../src/core/types";
import {
  applyRenderOverrides,
  getOrBuildBundle,
  getStringFlag,
  parseArgs,
  probeDurationMs,
  resolveProjectDir,
  resolveRuntimeDir,
  syncActiveProject,
} from "./shared";

interface QaFrameEntry {
  label: string;
  kind: "still" | "filmstrip";
  sceneId: string;
  frame: number;
  timeSec: number;
  path: string;
}

interface QaSheetEntry {
  label: string;
  path: string;
  covers: string[];
}

function stitchContactSheet(
  tilePaths: string[],
  cols: number,
  tileW: number,
  tileH: number,
  outPath: string
): void {
  if (tilePaths.length === 0) return;
  const inputs = tilePaths.flatMap((p) => ["-i", p]);
  let filterComplex: string;
  if (tilePaths.length === 1) {
    filterComplex = `[0:v]scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease,pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#050b16,setsar=1[out]`;
  } else {
    const scaled = tilePaths.map(
      (_, i) =>
        `[${i}:v]scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease,pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2:color=#050b16,setsar=1[v${i}]`
    );
    const layout = tilePaths
      .map((_, i) => `${(i % cols) * tileW}_${Math.floor(i / cols) * tileH}`)
      .join("|");
    const stackInputs = tilePaths.map((_, i) => `[v${i}]`).join("");
    filterComplex = `${scaled.join(";")};${stackInputs}xstack=inputs=${tilePaths.length}:layout=${layout}:fill=#050b16[out]`;
  }

  const ff = spawnSync(
    "ffmpeg",
    ["-y", ...inputs, "-filter_complex", filterComplex, "-map", "[out]", "-q:v", "3", outPath],
    { encoding: "utf8" }
  );
  if (ff.status !== 0) {
    throw new Error(`ffmpeg contact sheet failed for ${path.basename(outPath)}:\n${ff.stderr}`);
  }
}

async function runInBatches<T>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    await Promise.all(batch.map(worker));
  }
}

async function main() {
  const tStart = Date.now();
  const { flags } = parseArgs(process.argv.slice(2));
  const projectDir = resolveProjectDir(flags);
  const runtimeDir = resolveRuntimeDir(getStringFlag(flags, "cache-dir"));

  process.chdir(runtimeDir);
  const { slot, entryPoint, tsconfigPath, syncedTiming } = syncActiveProject(
    projectDir,
    runtimeDir
  );

  const rawTiming = syncedTiming;
  const timing = applyRenderOverrides(rawTiming, flags);
  const narrationPath = path.join(projectDir, "narration.mp3");

  // 1. TypeScript check
  const tscBin = path.join(runtimeDir, "node_modules", "typescript", "bin", "tsc");
  const tscRes = spawnSync(
    process.execPath,
    [tscBin, "--noEmit", "-p", tsconfigPath],
    { cwd: runtimeDir, encoding: "utf8" }
  );

  const tscPassed = tscRes.status === 0;
  const tscOutput = `${tscRes.stdout || ""}${tscRes.stderr || ""}`.trim();

  if (!tscPassed) {
    console.error("[odin-vc:qa] TypeScript check FAILED:\n" + tscOutput);
  } else {
    console.log("[odin-vc:qa] TypeScript check passed.");
  }

  // 2. Audio & timing sync check (against base timing.json)
  const isSilent = rawTiming.provider === "silent";
  const bgmPath = path.join(projectDir, "bgm.mp3");
  const actualDurationMs = isSilent
    ? fs.existsSync(bgmPath)
      ? probeDurationMs(bgmPath)
      : rawTiming.totalDurationMs
    : probeDurationMs(narrationPath);
  const deltaMs = Math.abs(actualDurationMs - rawTiming.totalDurationMs);
  const issues: string[] = [];
  const warnings: string[] = [];

  if (deltaMs > 500) {
    issues.push(
      `Audio duration mismatch: ${isSilent ? "bgm.mp3" : "narration.mp3"} is ${actualDurationMs}ms, timing.json totalDurationMs is ${rawTiming.totalDurationMs}ms (delta ${deltaMs}ms > 500ms).`
    );
  }

  if (!isSilent && rawTiming.words.length === 0) {
    issues.push("timing.json contains 0 word tokens; captions will be empty.");
  } else if (rawTiming.words.length > 0) {
    for (const w of rawTiming.words) {
      if (w.startMs < 0 || w.endMs <= w.startMs || w.endMs > actualDurationMs + 500) {
        issues.push(`Invalid word token timing for "${w.text}": [${w.startMs}, ${w.endMs}]`);
        break;
      }
    }
    const dashWord = rawTiming.words.find((w) => /[—–]/.test(w.text));
    if (dashWord) {
      warnings.push(
        `Caption hygiene: found em/en-dash in "${dashWord.text}" — replace with comma or period.`
      );
    }
  }

  let frameCursor = 0;
  for (const scene of rawTiming.scenes) {
    if (scene.startFrame !== frameCursor) {
      issues.push(
        `Scene "${scene.id}" startFrame ${scene.startFrame} != expected ${frameCursor} (gap or overlap).`
      );
      break;
    }
    frameCursor += scene.durationInFrames;
  }
  if (frameCursor !== rawTiming.totalFrames) {
    issues.push(
      `Sum of scene durationInFrames (${frameCursor}) != timing.totalFrames (${rawTiming.totalFrames}).`
    );
  }

  const minDurMs = 10_000;
  if (actualDurationMs < minDurMs) {
    warnings.push(`Video duration ${(actualDurationMs / 1000).toFixed(1)}s is shorter than ${(minDurMs / 1000).toFixed(0)}s.`);
  } else if (actualDurationMs > 90_000) {
    warnings.push(`Video duration ${(actualDurationMs / 1000).toFixed(1)}s exceeds 90s.`);
  }

  // 2b. Per-SFX Loudness Balance Audit (flags sustained horns/whistles/ambiences louder than narration!)
  const projectSfxDir = path.join(projectDir, "media", "sfx");
  if (fs.existsSync(projectSfxDir)) {
    const sfxWavs = fs.readdirSync(projectSfxDir).filter((f) => /\.wav$/i.test(f));
    for (const wav of sfxWavs) {
      const probe = spawnSync(
        "ffmpeg",
        ["-i", path.join(projectSfxDir, wav), "-af", "volumedetect", "-f", "null", "-"],
        { encoding: "utf8" }
      );
      const mm = (probe.stderr || "").match(/mean_volume:\s*([-\d.]+)\s*dB/i);
      const meanDb = mm ? parseFloat(mm[1]) : -22;
      if (Number.isFinite(meanDb) && meanDb > -16.5) {
        warnings.push(
          `Loud SFX "${wav}" (mean RMS ${meanDb.toFixed(1)} dB > -16.5 dB ceiling — will overpower voice!). Run: node skills/odin-vc/scripts/odin-vc.mjs sfx balance --project "${projectDir}"`
        );
      }
    }
  }

  const audioSyncPassed = issues.length === 0;
  if (!audioSyncPassed) {
    console.error("[odin-vc:qa] Audio/timing sync FAILED:", issues.join(" | "));
  } else {
    console.log(
      `[odin-vc:qa] Audio/timing sync passed (duration ${(actualDurationMs / 1000).toFixed(2)}s, ${timing.totalFrames} frames @ ${timing.fps}fps, ${timing.width}x${timing.height}, delta ${deltaMs}ms).`
    );
  }
  for (const w of warnings) {
    console.warn(`[odin-vc:qa] Warning: ${w}`);
  }

  // 3. Parallel Keyframe Stills + 2x2 Transition Filmstrips
  const qaFramesDir = path.join(projectDir, "qa-frames");
  fs.mkdirSync(qaFramesDir, { recursive: true });
  for (const existing of fs.readdirSync(qaFramesDir)) {
    if (existing.endsWith(".png") || existing.endsWith(".jpg")) {
      fs.unlinkSync(path.join(qaFramesDir, existing));
    }
  }

  const exportedFrames: QaFrameEntry[] = [];
  const exportedSheets: QaSheetEntry[] = [];
  let bundleMs = 0;
  let stillsMs = 0;
  let cacheHit = false;

  if (tscPassed) {
    const bundleInfo = await getOrBuildBundle(runtimeDir, slot, entryPoint);
    const serveUrl = bundleInfo.serveUrl;
    bundleMs = bundleInfo.bundleMs;
    cacheHit = bundleInfo.cacheHit;
    console.log(
      `[odin-vc:qa] Bundle ready (${cacheHit ? "cache hit" : `${(bundleMs / 1000).toFixed(2)}s`}).`
    );

    const tStills = Date.now();
    let browser: Awaited<ReturnType<typeof openBrowser>>;
    try {
      browser = await openBrowser("chrome", { chromiumOptions: { gl: "angle" } });
    } catch (err) {
      console.warn(
        `[odin-vc:qa] ANGLE browser launch failed (${err instanceof Error ? err.message : String(err)}); falling back to default chrome...`
      );
      browser = await openBrowser("chrome");
    }

    try {
      const composition = await selectComposition({
        serveUrl,
        id: "OdinVC",
        inputProps: { timing },
        puppeteerInstance: browser,
      });

      const stillJobs: Array<{
        label: string;
        sceneId: string;
        frame: number;
        outPath: string;
        scale: number;
      }> = [];

      const bridgeJobs: Array<{
        idx: number;
        label: string;
        sceneId: string;
        anchorFrame: number;
        subFrames: Array<{ frame: number; outPath: string }>;
        stripPath: string;
      }> = [];

      for (let i = 0; i < timing.scenes.length; i++) {
        const s = timing.scenes[i];

        if (i > 0) {
          const prev = timing.scenes[i - 1];
          const label = `bridge-${String(i).padStart(2, "0")}-${prev.id}-to-${s.id}`;
          const offsets = [-6, 0, 6, 12];
          const subFrames = offsets.map((off, subIdx) => ({
            frame: Math.max(0, Math.min(timing.totalFrames - 1, s.startFrame + off)),
            outPath: path.join(qaFramesDir, `.tmp-${label}-${subIdx}.jpg`),
          }));
          bridgeJobs.push({
            idx: i,
            label,
            sceneId: s.id,
            anchorFrame: s.startFrame,
            subFrames,
            stripPath: path.join(qaFramesDir, `${label}.jpg`),
          });
        }

        const earlyFrame = Math.min(
          timing.totalFrames - 1,
          s.startFrame + Math.round(s.durationInFrames * 0.2)
        );
        const midFrame = Math.min(
          timing.totalFrames - 1,
          s.startFrame + Math.round(s.durationInFrames * 0.5)
        );
        const lateFrame = Math.min(
          timing.totalFrames - 1,
          s.startFrame + Math.round(s.durationInFrames * 0.8)
        );

        const idxPad = String(i + 1).padStart(2, "0");
        const earlyLabel = `${idxPad}a-${s.id}-early`;
        const midLabel = `${idxPad}b-${s.id}-mid`;
        const lateLabel = `${idxPad}c-${s.id}-late`;

        stillJobs.push(
          {
            label: earlyLabel,
            sceneId: s.id,
            frame: earlyFrame,
            outPath: path.join(qaFramesDir, `${earlyLabel}.jpg`),
            scale: 0.5,
          },
          {
            label: midLabel,
            sceneId: s.id,
            frame: midFrame,
            outPath: path.join(qaFramesDir, `${midLabel}.jpg`),
            scale: 0.5,
          },
          {
            label: lateLabel,
            sceneId: s.id,
            frame: lateFrame,
            outPath: path.join(qaFramesDir, `${lateLabel}.jpg`),
            scale: 0.5,
          }
        );
      }

      const lastScene = timing.scenes[timing.scenes.length - 1];
      const outroFrame = Math.max(0, timing.totalFrames - Math.max(12, Math.round(timing.fps * 0.6)));
      stillJobs.push({
        label: "99-outro-end",
        sceneId: lastScene?.id ?? "outro",
        frame: outroFrame,
        outPath: path.join(qaFramesDir, "99-outro-end.jpg"),
        scale: 0.5,
      });

      const allRenderJobs = [
        ...stillJobs,
        ...bridgeJobs.flatMap((b) =>
          b.subFrames.map((sf, subIdx) => ({
            label: `${b.label}-sub${subIdx}`,
            sceneId: b.sceneId,
            frame: sf.frame,
            outPath: sf.outPath,
            scale: 0.35,
          }))
        ),
      ];

      await runInBatches(allRenderJobs, 4, async (job) => {
        await renderStill({
          composition,
          serveUrl,
          output: job.outPath,
          frame: job.frame,
          scale: job.scale,
          imageFormat: "jpeg",
          jpegQuality: 88,
          inputProps: { timing },
          puppeteerInstance: browser,
        });
      });

      for (const sJob of stillJobs) {
        exportedFrames.push({
          label: sJob.label,
          kind: "still",
          sceneId: sJob.sceneId,
          frame: sJob.frame,
          timeSec: Number((sJob.frame / timing.fps).toFixed(2)),
          path: sJob.outPath,
        });
      }

      // Stitch 2x2 transition filmstrips via ffmpeg xstack
      for (const bJob of bridgeJobs) {
        const ffArgs = [
          "-y",
          ...bJob.subFrames.flatMap((sf) => ["-i", sf.outPath]),
          "-filter_complex",
          "xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0",
          "-q:v",
          "3",
          bJob.stripPath,
        ];
        const ff = spawnSync("ffmpeg", ffArgs, { encoding: "utf8" });
        for (const sf of bJob.subFrames) {
          fs.rmSync(sf.outPath, { force: true });
        }
        if (ff.status !== 0) {
          throw new Error(`ffmpeg filmstrip failed for ${bJob.label}:\n${ff.stderr}`);
        }
        exportedFrames.push({
          label: bJob.label,
          kind: "filmstrip",
          sceneId: bJob.sceneId,
          frame: bJob.anchorFrame,
          timeSec: Number((bJob.anchorFrame / timing.fps).toFixed(2)),
          path: bJob.stripPath,
        });
      }

      exportedFrames.sort((a, b) => a.frame - b.frame || a.label.localeCompare(b.label));

      // Stitch token-efficient aspect-aware QA contact sheets (2-3 sheets cover all scenes + bridges + outro)
      const isPortrait = timing.height > timing.width;
      const isSquare = timing.width === timing.height;
      const sceneTileW = isPortrait ? 360 : isSquare ? 540 : 640;
      const sceneTileH = isPortrait ? 640 : isSquare ? 540 : 360;
      const bridgeCols = isPortrait ? 3 : 2;
      const bridgeTileW = isPortrait ? 480 : isSquare ? 640 : 960;
      const bridgeTileH = isPortrait ? 854 : isSquare ? 640 : 540;

      const sceneStills = stillJobs.filter((j) => j.label !== "99-outro-end");
      for (let chunkIdx = 0; chunkIdx < sceneStills.length; chunkIdx += 9) {
        const chunk = sceneStills.slice(chunkIdx, chunkIdx + 9);
        const sheetNum = Math.floor(chunkIdx / 9) + 1;
        const sheetLabel = `sheet-scenes-${sheetNum}`;
        const sheetPath = path.join(qaFramesDir, `${sheetLabel}.jpg`);
        stitchContactSheet(
          chunk.map((c) => c.outPath),
          3,
          sceneTileW,
          sceneTileH,
          sheetPath
        );
        exportedSheets.push({
          label: sheetLabel,
          path: sheetPath,
          covers: chunk.map((c) => c.label),
        });
      }

      const bridgeAndOutro = [
        ...bridgeJobs.map((b) => ({ label: b.label, path: b.stripPath })),
        ...stillJobs
          .filter((j) => j.label === "99-outro-end")
          .map((j) => ({ label: j.label, path: j.outPath })),
      ];
      if (bridgeAndOutro.length > 0) {
        const bridgeSheetPath = path.join(qaFramesDir, "sheet-bridges.jpg");
        stitchContactSheet(
          bridgeAndOutro.map((item) => item.path),
          bridgeCols,
          bridgeTileW,
          bridgeTileH,
          bridgeSheetPath
        );
        exportedSheets.push({
          label: "sheet-bridges",
          path: bridgeSheetPath,
          covers: bridgeAndOutro.map((item) => item.label),
        });
      }
    } finally {
      await browser.close({ silent: false });
    }

    stillsMs = Date.now() - tStills;
    console.log(
      `[odin-vc:qa] Exported ${exportedFrames.length} QA artifacts + ${exportedSheets.length} contact sheets in ${(stillsMs / 1000).toFixed(2)}s.`
    );
  }

  const totalMs = Date.now() - tStart;
  const passed = tscPassed && audioSyncPassed;
  const report = {
    passed,
    timingMs: { bundleMs, stillsMs, totalMs, cacheHit },
    tsc: { passed: tscPassed, output: tscOutput },
    audioSync: {
      passed: audioSyncPassed,
      actualDurationMs,
      timingDurationMs: rawTiming.totalDurationMs,
      deltaMs,
      issues,
      warnings,
    },
    sheets: exportedSheets,
    frames: exportedFrames,
  };

  const reportPath = path.join(projectDir, "qa-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(
    `[odin-vc:qa] Complete in ${(totalMs / 1000).toFixed(2)}s -> ${reportPath}`
  );

  if (!passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[odin-vc:qa] Error:", err);
  process.exit(1);
});

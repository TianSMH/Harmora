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
  const actualDurationMs = probeDurationMs(narrationPath);
  const deltaMs = Math.abs(actualDurationMs - rawTiming.totalDurationMs);
  const issues: string[] = [];
  const warnings: string[] = [];

  if (deltaMs > 500) {
    issues.push(
      `Audio duration mismatch: narration.mp3 is ${actualDurationMs}ms, timing.json totalDurationMs is ${rawTiming.totalDurationMs}ms (delta ${deltaMs}ms > 500ms).`
    );
  }

  if (rawTiming.words.length === 0) {
    issues.push("timing.json contains 0 word tokens; captions will be empty.");
  } else {
    for (const w of rawTiming.words) {
      if (w.startMs < 0 || w.endMs <= w.startMs || w.endMs > actualDurationMs + 500) {
        issues.push(`Invalid word token timing for "${w.text}": [${w.startMs}, ${w.endMs}]`);
        break;
      }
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

  if (actualDurationMs < 35_000) {
    warnings.push(`Video duration ${(actualDurationMs / 1000).toFixed(1)}s is shorter than 35s.`);
  } else if (actualDurationMs > 85_000) {
    warnings.push(`Video duration ${(actualDurationMs / 1000).toFixed(1)}s exceeds 85s.`);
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
    const browser = await openBrowser("chrome");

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
          s.startFrame + Math.round(s.durationInFrames * 0.25)
        );
        const lateFrame = Math.min(
          timing.totalFrames - 1,
          s.startFrame + Math.round(s.durationInFrames * 0.72)
        );

        const earlyLabel = `${String(i + 1).padStart(2, "0")}a-${s.id}-early`;
        const lateLabel = `${String(i + 1).padStart(2, "0")}b-${s.id}-late`;

        stillJobs.push(
          {
            label: earlyLabel,
            sceneId: s.id,
            frame: earlyFrame,
            outPath: path.join(qaFramesDir, `${earlyLabel}.jpg`),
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

      await runInBatches(allRenderJobs, 6, async (job) => {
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
    } finally {
      await browser.close({ silent: false });
    }

    stillsMs = Date.now() - tStills;
    console.log(
      `[odin-vc:qa] Exported ${exportedFrames.length} QA artifacts in ${(stillsMs / 1000).toFixed(2)}s.`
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

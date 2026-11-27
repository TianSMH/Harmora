import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import type { TimingData } from "../src/core/types";
import {
  getStringFlag,
  parseArgs,
  probeDurationMs,
  resolveProjectDir,
  resolveRuntimeDir,
  syncActiveProject,
} from "./shared";

interface QaFrameEntry {
  label: string;
  sceneId: string;
  frame: number;
  timeSec: number;
  path: string;
}

async function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  const projectDir = resolveProjectDir(flags);
  const runtimeDir = resolveRuntimeDir(getStringFlag(flags, "cache-dir"));

  process.chdir(runtimeDir);
  syncActiveProject(projectDir, runtimeDir);

  const timing = JSON.parse(
    fs.readFileSync(path.join(projectDir, "timing.json"), "utf8")
  ) as TimingData;
  const narrationPath = path.join(projectDir, "narration.mp3");

  // 1. TypeScript check
  const tscBin = path.join(runtimeDir, "node_modules", "typescript", "bin", "tsc");
  const tscRes = spawnSync(
    process.execPath,
    [tscBin, "--noEmit", "-p", path.join(runtimeDir, "tsconfig.json")],
    { cwd: runtimeDir, encoding: "utf8" }
  );

  const tscPassed = tscRes.status === 0;
  const tscOutput = `${tscRes.stdout || ""}${tscRes.stderr || ""}`.trim();

  if (!tscPassed) {
    console.error("[odin-vc:qa] TypeScript check FAILED:\n" + tscOutput);
  } else {
    console.log("[odin-vc:qa] TypeScript check passed.");
  }

  // 2. Audio & timing sync check
  const actualDurationMs = probeDurationMs(narrationPath);
  const deltaMs = Math.abs(actualDurationMs - timing.totalDurationMs);
  const issues: string[] = [];
  const warnings: string[] = [];

  if (deltaMs > 500) {
    issues.push(
      `Audio duration mismatch: narration.mp3 is ${actualDurationMs}ms, timing.json totalDurationMs is ${timing.totalDurationMs}ms (delta ${deltaMs}ms > 500ms).`
    );
  }

  if (timing.words.length === 0) {
    issues.push("timing.json contains 0 word tokens; captions will be empty.");
  } else {
    for (const w of timing.words) {
      if (w.startMs < 0 || w.endMs <= w.startMs || w.endMs > actualDurationMs + 500) {
        issues.push(`Invalid word token timing for "${w.text}": [${w.startMs}, ${w.endMs}]`);
        break;
      }
    }
  }

  let frameCursor = 0;
  for (const scene of timing.scenes) {
    if (scene.startFrame !== frameCursor) {
      issues.push(
        `Scene "${scene.id}" startFrame ${scene.startFrame} != expected ${frameCursor} (gap or overlap).`
      );
      break;
    }
    frameCursor += scene.durationInFrames;
  }
  if (frameCursor !== timing.totalFrames) {
    issues.push(
      `Sum of scene durationInFrames (${frameCursor}) != timing.totalFrames (${timing.totalFrames}).`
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
      `[odin-vc:qa] Audio/timing sync passed (duration ${(actualDurationMs / 1000).toFixed(2)}s, ${timing.totalFrames} frames, delta ${deltaMs}ms).`
    );
  }
  for (const w of warnings) {
    console.warn(`[odin-vc:qa] Warning: ${w}`);
  }

  // 3. Keyframe visual export
  const qaFramesDir = path.join(projectDir, "qa-frames");
  fs.mkdirSync(qaFramesDir, { recursive: true });
  for (const existing of fs.readdirSync(qaFramesDir)) {
    if (existing.endsWith(".png")) {
      fs.unlinkSync(path.join(qaFramesDir, existing));
    }
  }

  const exportedFrames: QaFrameEntry[] = [];

  if (tscPassed) {
    console.log("[odin-vc:qa] Bundling composition for keyframe capture...");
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

    const targets: Array<{ label: string; sceneId: string; frame: number }> = [];

    for (let i = 0; i < timing.scenes.length; i++) {
      const s = timing.scenes[i];

      if (i > 0) {
        targets.push({
          label: `${String(i).padStart(2, "0")}-bridge-${timing.scenes[i - 1].id}-to-${s.id}`,
          sceneId: s.id,
          frame: Math.min(timing.totalFrames - 1, s.startFrame + 3),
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

      targets.push({
        label: `${String(i + 1).padStart(2, "0")}a-${s.id}-early`,
        sceneId: s.id,
        frame: earlyFrame,
      });
      targets.push({
        label: `${String(i + 1).padStart(2, "0")}b-${s.id}-late`,
        sceneId: s.id,
        frame: lateFrame,
      });
    }

    const lastScene = timing.scenes[timing.scenes.length - 1];
    targets.push({
      label: "99-outro-end",
      sceneId: lastScene?.id ?? "outro",
      frame: Math.max(0, timing.totalFrames - 18),
    });

    for (const target of targets) {
      const outPng = path.join(qaFramesDir, `${target.label}.png`);
      await renderStill({
        composition,
        serveUrl,
        output: outPng,
        frame: target.frame,
        inputProps: { timing },
      });
      exportedFrames.push({
        label: target.label,
        sceneId: target.sceneId,
        frame: target.frame,
        timeSec: Number((target.frame / timing.fps).toFixed(2)),
        path: outPng,
      });
      console.log(`[odin-vc:qa] Captured ${path.basename(outPng)} (frame ${target.frame})`);
    }
  }

  const passed = tscPassed && audioSyncPassed;
  const report = {
    passed,
    tsc: { passed: tscPassed, output: tscOutput },
    audioSync: {
      passed: audioSyncPassed,
      actualDurationMs,
      timingDurationMs: timing.totalDurationMs,
      deltaMs,
      issues,
      warnings,
    },
    frames: exportedFrames,
  };

  const reportPath = path.join(projectDir, "qa-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`[odin-vc:qa] Report written to ${reportPath}`);

  if (!passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[odin-vc:qa] Error:", err);
  process.exit(1);
});

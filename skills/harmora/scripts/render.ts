import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { applyStudioMaster, measureAudioTelemetry } from "./audio-master";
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

function verifyRenderedOutput(filePath: string): void {
  const probe = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ],
    { encoding: "utf8" }
  );

  if (probe.status !== 0) {
    console.warn(`[harmora:render] Warning: ffprobe verification failed: ${probe.stderr.trim()}`);
    return;
  }

  const parsed = JSON.parse(probe.stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      sample_rate?: string;
      channels?: number;
    }>;
  };

  const vStream = parsed.streams?.find((s) => s.codec_type === "video");
  const aStream = parsed.streams?.find((s) => s.codec_type === "audio");
  const dur = parseFloat(parsed.format?.duration ?? "0") || 0;

  let fpsLabel = "?";
  if (vStream?.avg_frame_rate && vStream.avg_frame_rate.includes("/")) {
    const [n, d] = vStream.avg_frame_rate.split("/").map(Number);
    if (d > 0) fpsLabel = (n / d).toFixed(2).replace(/\.00$/, "");
  }

  let audioSummary = "audio=none";
  if (aStream) {
    const tel = measureAudioTelemetry(filePath);
    const tpk = tel.truePeakDbtp ?? tel.maxDb;
    const headroomOk = tpk === null || tpk <= -0.5;
    const lufsLabel = tel.integratedLufs !== null ? `I=${tel.integratedLufs.toFixed(1)}LUFS` : `mean=${tel.meanDb ?? "?"}dB`;
    const lraLabel = tel.lraLu !== null ? ` LRA=${tel.lraLu.toFixed(1)}LU` : "";
    const peakLabel = tel.truePeakDbtp !== null ? `TPK=${tel.truePeakDbtp.toFixed(1)}dBTP` : `peak=${tel.maxDb ?? "?"}dB`;
    audioSummary = `audio=${aStream.codec_name ?? "?"} ${aStream.sample_rate ?? "?"}Hz ${aStream.channels ?? "?"}ch ${lufsLabel}${lraLabel} ${peakLabel} (${headroomOk ? "headroom OK" : "CLIP RISK"})`;
    if (!headroomOk) {
      console.warn(
        `[harmora:render] WARNING: Audio true peak ${tpk} dB exceeds -0.5 dB ceiling. Re-run with studio mastering or lower AudioMix levels.`
      );
    }
  }

  const videoSummary = vStream
    ? `${vStream.width}x${vStream.height} @ ${fpsLabel}fps (${vStream.codec_name ?? "?"})`
    : "video=none";

  console.log(
    `[harmora:render] Verified: ${videoSummary}, ${dur.toFixed(2)}s | ${audioSummary}`
  );
}

async function main() {
  const tStart = Date.now();
  const { flags } = parseArgs(process.argv.slice(2));
  const projectDir = resolveProjectDir(flags);
  const runtimeDir = resolveRuntimeDir(getStringFlag(flags, "cache-dir"));
  const outFlag = getStringFlag(flags, "out");
  const crfFlag = getStringFlag(flags, "crf");
  const isDraft = hasFlag(flags, "draft");
  const noHw = hasFlag(flags, "no-hw");
  const noMaster = hasFlag(flags, "no-master");
  // 2-pass linear -14 LUFS / -1.0 dBTP studio mastering is DEFAULT ON for final renders (drafts stay fast unless --master is passed)
  const masterAudio = hasFlag(flags, "master") || (!isDraft && !noMaster);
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
    `[harmora:render] Bundle ready (${cacheHit ? "cache hit" : `${(bundleMs / 1000).toFixed(2)}s`}).`
  );

  const composition = await selectComposition({
    serveUrl,
    id: "Harmora",
    inputProps: { timing },
  });

  const outW = Math.round(timing.width * scale);
  const outH = Math.round(timing.height * scale);
  console.log(
    `[harmora:render] Rendering ${outW}x${outH} @ ${timing.fps}fps (${timing.totalFrames} frames, concurrency=${concurrency}, draft=${isDraft}, master=${masterAudio})...`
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
      sampleRate: 48000,
      audioBitrate: masterAudio ? "320k" : "192k",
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
          console.log(`[harmora:render] Progress: ${pct}%`);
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
        `[harmora:render] Hardware-accelerated pass failed (${err instanceof Error ? err.message : String(err)}); retrying with software fallback...`
      );
      await runRender(false);
    }
  }

  if (masterAudio) {
    const narrationPath = path.join(projectDir, "narration.mp3");
    const isVoiced = timing.provider !== "silent" && fs.existsSync(narrationPath);
    console.log(
      `[harmora:render] Applying 2-pass linear studio master (-14.0 LUFS / -1.0 dBTP, 48kHz, <120Hz mono-bass, glue${isVoiced ? ", Hybrid Voiced vocal-pocket" : ""})...`
    );
    applyStudioMaster(outputLocation, {
      targetLufs: -14.0,
      truePeakDb: -1.4,
      lra: 8.0,
      narrationPath: isVoiced ? narrationPath : undefined,
      audioBitrate: "256k",
    });
  }

  verifyRenderedOutput(outputLocation);

  const renderMs = Date.now() - tRender;
  const totalMs = Date.now() - tStart;
  const stat = fs.statSync(outputLocation);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);

  console.log(
    `[harmora:render] Complete -> ${outputLocation} (${sizeMb} MB, ${(timing.totalDurationMs / 1000).toFixed(2)}s)`
  );
  console.log(
    `[harmora:render] Timing: bundle=${(bundleMs / 1000).toFixed(2)}s (hit=${cacheHit}), render=${(renderMs / 1000).toFixed(2)}s, total=${(totalMs / 1000).toFixed(2)}s`
  );
}

main().catch((err) => {
  console.error("[harmora:render] Error:", err);
  process.exit(1);
});

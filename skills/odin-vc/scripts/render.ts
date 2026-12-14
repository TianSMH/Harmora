import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderMedia, selectComposition } from "@remotion/renderer";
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

function applyLoudnormMaster(filePath: string): void {
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath) || ".mp4";
  const base = path.basename(filePath, ext);
  const tmpPath = path.join(dir, `.${base}.master-tmp${ext}`);

  const ff = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      filePath,
      "-c:v",
      "copy",
      "-af",
      "loudnorm=I=-14:TP=-1.0:LRA=11",
      "-ar",
      "48000",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      tmpPath,
    ],
    { encoding: "utf8" }
  );

  if (ff.status !== 0 || !fs.existsSync(tmpPath)) {
    fs.rmSync(tmpPath, { force: true });
    throw new Error(`ffmpeg --master loudnorm failed:\n${ff.stderr}`);
  }

  fs.renameSync(tmpPath, filePath);
}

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
    console.warn(`[odin-vc:render] Warning: ffprobe verification failed: ${probe.stderr.trim()}`);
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
    const vol = spawnSync(
      "ffmpeg",
      ["-hide_banner", "-i", filePath, "-vn", "-af", "volumedetect", "-f", "null", "-"],
      { encoding: "utf8" }
    );
    const stderr = vol.stderr ?? "";
    const meanM = stderr.match(/mean_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/i);
    const maxM = stderr.match(/max_volume:\s*(-?[0-9]+(?:\.[0-9]+)?)\s*dB/i);
    const meanDb = meanM ? parseFloat(meanM[1]) : null;
    const maxDb = maxM ? parseFloat(maxM[1]) : null;
    const headroomOk = maxDb === null || maxDb <= -0.5;
    audioSummary = `audio=${aStream.codec_name ?? "?"} ${aStream.sample_rate ?? "?"}Hz ${aStream.channels ?? "?"}ch mean=${meanDb ?? "?"}dB peak=${maxDb ?? "?"}dB (${headroomOk ? "headroom OK" : "CLIP RISK"})`;
    if (!headroomOk) {
      console.warn(
        `[odin-vc:render] WARNING: Audio peak ${maxDb} dB exceeds -0.5 dB headroom ceiling. Re-run with --master or lower AudioMix levels.`
      );
    }
  }

  const videoSummary = vStream
    ? `${vStream.width}x${vStream.height} @ ${fpsLabel}fps (${vStream.codec_name ?? "?"})`
    : "video=none";

  console.log(
    `[odin-vc:render] Verified: ${videoSummary}, ${dur.toFixed(2)}s | ${audioSummary}`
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
  const masterAudio = hasFlag(flags, "master");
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
    `[odin-vc:render] Rendering ${outW}x${outH} @ ${timing.fps}fps (${timing.totalFrames} frames, concurrency=${concurrency}, draft=${isDraft}, master=${masterAudio})...`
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

  if (masterAudio) {
    console.log(`[odin-vc:render] Applying EBU R128 loudnorm mastering (-14 LUFS / -1.0 dBTP)...`);
    applyLoudnormMaster(outputLocation);
  }

  verifyRenderedOutput(outputLocation);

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

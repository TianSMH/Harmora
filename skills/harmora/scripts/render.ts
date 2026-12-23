import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderMedia, selectComposition } from "@remotion/renderer";
import {
  applyStudioMaster,
  masterSeparateBusesToWav,
  measureAudioTelemetry,
} from "./audio-master";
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface SfxStemTelemetry {
  outWav: string;
  sampleRate: number;
  durationSec: number;
  cuesMixed: number;
  peakDb: number;
  rmsDb: number;
  stereoCorr: number;
  harshnessPct: number;
}

interface SfxManifestMeta {
  replaceRemotionAudio?: boolean;
  offlineMix?: boolean;
  mode?: string;
  mixBgmPlan?: boolean;
  bgmPlan?: Record<string, unknown>;
  bgm?: Record<string, unknown>;
  voice?: Record<string, unknown>;
}

function resolveStemPython(): string | null {
  const candidates: string[] = [];
  if (process.env.HARMORA_VOICE_ENV && process.env.HARMORA_VOICE_ENV.trim().length > 0) {
    const envDir = path.resolve(process.env.HARMORA_VOICE_ENV);
    candidates.push(
      process.platform === "win32"
        ? path.join(envDir, "Scripts", "python.exe")
        : path.join(envDir, "bin", "python")
    );
  }
  const defaultEnv = path.join(os.homedir(), ".cache", "harmora", "voice-env");
  candidates.push(
    process.platform === "win32"
      ? path.join(defaultEnv, "Scripts", "python.exe")
      : path.join(defaultEnv, "bin", "python")
  );
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function resolveMixStemScript(): string | null {
  const candidates = [
    path.join(__dirname, "mix-audio-stem.py"),
    process.env.HARMORA_SKILL_DIR
      ? path.join(process.env.HARMORA_SKILL_DIR, "scripts", "mix-audio-stem.py")
      : "",
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

function runMixAudioStem(
  pythonBin: string,
  scriptPath: string,
  manifestPath: string,
  outWavPath: string,
  runtimeDir: string,
  extraArgs: string[] = []
): SfxStemTelemetry {
  const res = spawnSync(
    pythonBin,
    [scriptPath, "--manifest", manifestPath, "--out", outWavPath, ...extraArgs],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        HARMORA_RUNTIME_DIR: runtimeDir,
        ...(process.env.HARMORA_SKILL_DIR ? { HARMORA_SKILL_DIR: process.env.HARMORA_SKILL_DIR } : {}),
      },
      maxBuffer: 16 * 1024 * 1024,
    }
  );
  if (res.status !== 0 || !fs.existsSync(outWavPath)) {
    throw new Error(
      `mix-audio-stem.py failed (exit=${res.status}): ${(res.stderr || res.stdout || "").trim()}`
    );
  }
  const stdout = (res.stdout || "").trim();
  const start = stdout.indexOf("{");
  const end = stdout.lastIndexOf("}");
  if (start !== -1 && end > start) {
    return JSON.parse(stdout.slice(start, end + 1)) as SfxStemTelemetry;
  }
  return {
    outWav: outWavPath,
    sampleRate: 48000,
    durationSec: 0,
    cuesMixed: 0,
    peakDb: -1,
    rmsDb: -24,
    stereoCorr: 0.75,
    harshnessPct: 0,
  };
}

function probeHasAudioStream(filePath: string): boolean {
  const res = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "a",
      "-show_entries",
      "stream=codec_type",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { encoding: "utf8" }
  );
  return res.status === 0 && (res.stdout || "").trim().length > 0;
}

function muxAudioTrackIntoMp4(
  videoMp4Path: string,
  audioWavPath: string,
  audioBitrate = "256k"
): void {
  const dir = path.dirname(videoMp4Path);
  const ext = path.extname(videoMp4Path) || ".mp4";
  const base = path.basename(videoMp4Path, ext);
  const tmpPath = path.join(dir, `.${base}.stem-mux-tmp${ext}`);

  const res = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-v",
      "error",
      "-i",
      videoMp4Path,
      "-i",
      audioWavPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "copy",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-c:a",
      "aac",
      "-b:a",
      audioBitrate,
      "-shortest",
      "-movflags",
      "+faststart",
      tmpPath,
    ],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
  if (res.status !== 0 || !fs.existsSync(tmpPath)) {
    fs.rmSync(tmpPath, { force: true });
    throw new Error(`FFmpeg stem mux failed: ${(res.stderr || "").trim()}`);
  }
  fs.renameSync(tmpPath, videoMp4Path);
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
  const noStem = hasFlag(flags, "no-stem");
  const forceUseStem = hasFlag(flags, "use-stem");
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

  // Optional automatic offline 48kHz spatial SFX stem rendering when project contains `sfx-manifest.json`
  const sfxManifestPath = path.join(projectDir, "sfx-manifest.json");
  const sfxStemPath = path.join(projectDir, "sfx-stem.wav");
  let manifestMeta: SfxManifestMeta = {};
  let hasSfxStem = false;
  let stemPython: string | null = null;
  let mixStemScript: string | null = null;

  if (!noStem && fs.existsSync(sfxManifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(sfxManifestPath, "utf8")) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        manifestMeta = parsed as SfxManifestMeta;
      }
    } catch (err) {
      console.warn(
        `[harmora:render] Warning: could not parse sfx-manifest.json (${err instanceof Error ? err.message : String(err)}); skipping offline stem.`
      );
    }

    stemPython = resolveStemPython();
    mixStemScript = resolveMixStemScript();
    if (stemPython && mixStemScript) {
      const tStem = Date.now();
      const tel = runMixAudioStem(
        stemPython,
        mixStemScript,
        sfxManifestPath,
        sfxStemPath,
        runtimeDir
      );
      hasSfxStem = true;
      console.log(
        `[harmora:render] Spatial SFX stem rendered (${((Date.now() - tStem) / 1000).toFixed(2)}s): ` +
          `${tel.cuesMixed} cues, ${tel.durationSec}s, peak=${tel.peakDb}dB, rms=${tel.rmsDb}dB, corr=${tel.stereoCorr} -> ${sfxStemPath}`
      );
    } else if (forceUseStem) {
      throw new Error(
        `--use-stem requested, but Harmora Python audio env or mix-audio-stem.py was not found (set HARMORA_VOICE_ENV).`
      );
    } else {
      console.warn(
        `[harmora:render] Note: sfx-manifest.json detected, but Python audio env was not found; using Remotion <AudioMix> audio.`
      );
    }
  }

  process.chdir(runtimeDir);
  const { slot, entryPoint, syncedTiming } = syncActiveProject(projectDir, runtimeDir);

  // Mirror rendered sfx-stem.wav into the active slot public dir so compositions can also reference it directly
  if (hasSfxStem && fs.existsSync(sfxStemPath)) {
    const slotStemDest = path.join(runtimeDir, "public", "slots", slot, "sfx-stem.wav");
    fs.mkdirSync(path.dirname(slotStemDest), { recursive: true });
    fs.copyFileSync(sfxStemPath, slotStemDest);
  }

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

  const narrationPath = path.join(projectDir, "narration.mp3");
  const isVoiced = timing.provider !== "silent" && fs.existsSync(narrationPath);
  let alreadyMasteredViaBuses = false;

  if (hasSfxStem && fs.existsSync(sfxStemPath)) {
    const remotionHasAudio = probeHasAudioStream(outputLocation);
    const manifestRequestsReplace =
      manifestMeta.replaceRemotionAudio === true ||
      manifestMeta.offlineMix === true ||
      manifestMeta.mode === "replace";
    const shouldMuxOfflineStem = forceUseStem || manifestRequestsReplace || !remotionHasAudio;

    if (shouldMuxOfflineStem) {
      const tmpBgmBusWav = path.join(projectDir, ".harmora-bgm-plan-tmp.wav");
      const tmpMasterBusWav = path.join(projectDir, ".harmora-offline-master-tmp.wav");
      try {
        let resolvedBgmBus: string | undefined;
        if (manifestMeta.bgmPlan && stemPython && mixStemScript) {
          runMixAudioStem(
            stemPython,
            mixStemScript,
            sfxManifestPath,
            tmpBgmBusWav,
            runtimeDir,
            ["--bgm-only"]
          );
          resolvedBgmBus = tmpBgmBusWav;
        } else {
          const bgmWav = path.join(projectDir, "bgm.wav");
          const bgmMp3 = path.join(projectDir, "bgm.mp3");
          if (fs.existsSync(bgmWav)) resolvedBgmBus = bgmWav;
          else if (fs.existsSync(bgmMp3)) resolvedBgmBus = bgmMp3;
        }

        if (resolvedBgmBus) {
          console.log(
            `[harmora:render] Muxing offline spatial stems (sfx-stem.wav + ${manifestMeta.bgmPlan ? "bgmPlan 4-stem bus" : path.basename(resolvedBgmBus)}${isVoiced ? " + narration.mp3 LR4 vocal-pocket" : ""}) -> 2-pass linear -14 LUFS master...`
          );
          masterSeparateBusesToWav(
            {
              bgmPath: resolvedBgmBus,
              narrationPath: isVoiced ? narrationPath : undefined,
              sfxBusPath: sfxStemPath,
            },
            tmpMasterBusWav,
            {
              targetLufs: -14.0,
              truePeakDb: -1.4,
              lra: 8.0,
            }
          );
          muxAudioTrackIntoMp4(outputLocation, tmpMasterBusWav, masterAudio ? "256k" : "192k");
          alreadyMasteredViaBuses = true;
        } else {
          console.log(
            `[harmora:render] Muxing offline spatial SFX stem (${sfxStemPath}) into ${path.basename(outputLocation)}...`
          );
          muxAudioTrackIntoMp4(outputLocation, sfxStemPath, masterAudio ? "320k" : "192k");
        }
      } finally {
        fs.rmSync(tmpBgmBusWav, { force: true });
        fs.rmSync(tmpMasterBusWav, { force: true });
      }
    } else {
      console.log(
        `[harmora:render] Spatial SFX stem synced -> ${sfxStemPath} (keeping Remotion <AudioMix> audio; pass --use-stem or set "replaceRemotionAudio": true in sfx-manifest.json to mux offline stem instead).`
      );
    }
  }

  if (masterAudio && !alreadyMasteredViaBuses) {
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

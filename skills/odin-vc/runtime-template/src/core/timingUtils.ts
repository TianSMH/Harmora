import type { SceneTiming, TimingData, VideoFormat } from "./types";

export function scaleTiming(
  timing: TimingData,
  targetFps?: number,
  format?: VideoFormat
): TimingData {
  const fps = targetFps && targetFps > 0 ? targetFps : timing.fps;
  const width = format === "9:16" ? 1080 : format === "16:9" ? 1920 : timing.width;
  const height = format === "9:16" ? 1920 : format === "16:9" ? 1080 : timing.height;

  if (fps === timing.fps && width === timing.width && height === timing.height) {
    return timing;
  }

  const totalFrames = Math.max(1, Math.ceil((timing.totalDurationMs / 1000) * fps));
  let frameCursor = 0;

  const scenes: SceneTiming[] = timing.scenes.map((scene, idx) => {
    const startFrame = frameCursor;
    const isLast = idx === timing.scenes.length - 1;
    const targetEndFrame = isLast
      ? totalFrames
      : Math.min(totalFrames, Math.round((scene.endMs / 1000) * fps));
    const durationInFrames = Math.max(1, targetEndFrame - startFrame);
    frameCursor = startFrame + durationInFrames;

    return {
      ...scene,
      startFrame,
      durationInFrames,
    };
  });

  return {
    ...timing,
    fps,
    width,
    height,
    totalFrames,
    scenes,
  };
}

/** Return 30fps-normalized start/duration/end bounds for a scene index. */
export function sceneBounds30(
  timing: TimingData,
  idx: number
): { start30: number; dur30: number; end30: number } {
  const s = timing.scenes[idx];
  if (!s) {
    const start30 = idx * 240;
    return { start30, dur30: 240, end30: start30 + 240 };
  }
  const start30 = Math.round((s.startMs / 1000) * 30);
  const end30 = Math.round((s.endMs / 1000) * 30);
  const dur30 = Math.max(30, end30 - start30);
  return { start30, dur30, end30: start30 + dur30 };
}

/** Return 30fps-normalized scene-local frame for a word matching pattern (in `scene.words`). */
export function wordFrame30(
  timing: TimingData,
  sceneIndex: number,
  pattern: string | RegExp,
  fallbackLocal30 = 15
): number {
  const scene = timing.scenes[sceneIndex];
  if (!scene || !scene.words || scene.words.length === 0) return fallbackLocal30;
  const regex =
    typeof pattern === "string"
      ? new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
      : pattern;
  const hit = scene.words.find((w) => regex.test(w.text));
  if (!hit) return fallbackLocal30;
  const sceneStart30 = Math.round((scene.startMs / 1000) * 30);
  const hit30 = Math.round((hit.startMs / 1000) * 30);
  return Math.max(0, hit30 - sceneStart30);
}

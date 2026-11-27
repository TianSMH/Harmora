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

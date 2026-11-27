import type { CSSProperties } from "react";
import { Easing, interpolate, spring } from "remotion";
import { SWISS_SPRINGS } from "./tokens";

export function enterUp(
  frame: number,
  fps: number,
  delayFrames = 0,
  distance = 28
): CSSProperties {
  const progress = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: SWISS_SPRINGS.crisp,
  });
  return {
    opacity: interpolate(progress, [0, 0.35], [0, 1], {
      extrapolateRight: "clamp",
    }),
    transform: `translateY(${interpolate(progress, [0, 1], [distance, 0])}px)`,
  };
}

export function enterScale(
  frame: number,
  fps: number,
  delayFrames = 0,
  from = 0.92
): CSSProperties {
  const progress = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: SWISS_SPRINGS.editorial,
  });
  return {
    opacity: interpolate(progress, [0, 0.3], [0, 1], {
      extrapolateRight: "clamp",
    }),
    transform: `scale(${interpolate(progress, [0, 1], [from, 1])})`,
  };
}

export function revealClip(
  frame: number,
  fps: number,
  delayFrames = 0,
  direction: "up" | "left" = "up"
): CSSProperties {
  const progress = spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: SWISS_SPRINGS.editorial,
  });
  const pct = interpolate(progress, [0, 1], [100, 0]);
  if (direction === "left") {
    return { clipPath: `inset(0 ${pct}% 0 0)` };
  }
  return { clipPath: `inset(${pct}% 0 0 0)` };
}

export function drawProgress(
  frame: number,
  fps: number,
  delayFrames = 0
): number {
  return spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: SWISS_SPRINGS.editorial,
  });
}

export function ruleProgress(
  frame: number,
  fps: number,
  delayFrames = 0
): number {
  return spring({
    frame: Math.max(0, frame - delayFrames),
    fps,
    config: SWISS_SPRINGS.crisp,
  });
}

export function countUp(
  frame: number,
  startFrame: number,
  durationFrames: number,
  target: number
): number {
  const t = interpolate(frame, [startFrame, startFrame + durationFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  return Math.round(t * target);
}

export function sceneFadeOut(
  frame: number,
  durationInFrames: number,
  fadeFrames = 6
): number {
  if (durationInFrames <= fadeFrames * 2) return 1;
  return interpolate(
    frame,
    [durationInFrames - fadeFrames, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
}

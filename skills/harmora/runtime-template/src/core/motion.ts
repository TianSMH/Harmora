import type { CSSProperties } from "react";
import { Easing, interpolate, spring } from "remotion";
import { SWISS_SPRINGS } from "./tokens";
import type { TimingData } from "./types";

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

// --- v2 Cinema Motion Primitives ---

export function wordFrame(
  timing: TimingData,
  sceneIndex: number,
  pattern: string | RegExp,
  fallbackLocalFrame = 15
): number {
  const scene = timing.scenes[sceneIndex];
  if (!scene || !scene.words || scene.words.length === 0) {
    return fallbackLocalFrame;
  }

  const regex =
    typeof pattern === "string"
      ? new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
      : pattern;

  const matched = scene.words.find((w) => regex.test(w.text));
  if (!matched) {
    return fallbackLocalFrame;
  }

  const globalFrame = Math.round((matched.startMs / 1000) * timing.fps);
  return Math.max(0, globalFrame - scene.startFrame);
}

export function squashPop(
  frame: number,
  fps: number,
  triggerFrame = 0
): { opacity: number; transform: string } {
  const local = frame - triggerFrame;
  if (local < 0) {
    return { opacity: 0, transform: "scale(0, 0)" };
  }

  const p = spring({
    frame: local,
    fps,
    config: { damping: 12, stiffness: 280, mass: 0.65 },
  });

  // Squash & stretch impulse in early settle frames
  const wobble = Math.sin(Math.min(1, local / 14) * Math.PI * 2) * Math.exp(-local * 0.16);
  const scaleX = Math.max(0.01, p + wobble * 0.14);
  const scaleY = Math.max(0.01, p - wobble * 0.12);

  return {
    opacity: Math.min(1, p * 2.5),
    transform: `scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`,
  };
}

export function idleFloat(
  frame: number,
  ampPx = 8,
  periodFrames = 90,
  phase = 0
): number {
  return Math.sin((frame / Math.max(1, periodFrames)) * Math.PI * 2 + phase) * ampPx;
}

export function idlePulse(
  frame: number,
  min = 0.96,
  max = 1.04,
  periodFrames = 70,
  phase = 0
): number {
  const u = (Math.sin((frame / Math.max(1, periodFrames)) * Math.PI * 2 + phase) + 1) * 0.5;
  return min + (max - min) * u;
}

export function whipProgress(
  frame: number,
  startFrame: number,
  durationFrames = 18
): number {
  const t = Math.max(0, Math.min(1, (frame - startFrame) / Math.max(1, durationFrames)));
  return t < 0.5
    ? 0.5 * Math.pow(2 * t, 3.2)
    : 1 - 0.5 * Math.pow(2 * (1 - t), 3.2);
}

export function cubicBezierPoint(
  t: number,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number]
): { x: number; y: number; angleDeg: number } {
  const u = Math.max(0, Math.min(1, t));
  const inv = 1 - u;

  const x =
    inv * inv * inv * p0[0] +
    3 * inv * inv * u * p1[0] +
    3 * inv * u * u * p2[0] +
    u * u * u * p3[0];
  const y =
    inv * inv * inv * p0[1] +
    3 * inv * inv * u * p1[1] +
    3 * inv * u * u * p2[1] +
    u * u * u * p3[1];

  const dx =
    3 * inv * inv * (p1[0] - p0[0]) +
    6 * inv * u * (p2[0] - p1[0]) +
    3 * u * u * (p3[0] - p2[0]);
  const dy =
    3 * inv * inv * (p1[1] - p0[1]) +
    6 * inv * u * (p2[1] - p1[1]) +
    3 * u * u * (p3[1] - p2[1]);

  return {
    x,
    y,
    angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

export function burstParticles(
  frame: number,
  triggerFrame: number,
  count = 10,
  maxRadius = 110,
  seed = 1
): Array<{ x: number; y: number; scale: number; opacity: number; rotate: number }> {
  const local = frame - triggerFrame;
  if (local < 0 || local > 28) return [];

  const t = local / 28;
  const easeOut = 1 - Math.pow(1 - t, 3);
  const opacity = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);

  const out: Array<{ x: number; y: number; scale: number; opacity: number; rotate: number }> = [];
  for (let i = 0; i < count; i++) {
    const hash = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
    const frac = hash - Math.floor(hash);
    const angle = (i / count) * Math.PI * 2 + (frac - 0.5) * 0.45;
    const dist = maxRadius * (0.55 + frac * 0.5) * easeOut;

    out.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      scale: (1 - t * 0.55) * (0.65 + frac * 0.5),
      opacity,
      rotate: (angle * 180) / Math.PI + t * 90,
    });
  }
  return out;
}

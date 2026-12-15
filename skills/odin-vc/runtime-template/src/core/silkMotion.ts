import type { CSSProperties } from "react";
import { Easing, interpolate, spring } from "remotion";

export type SilkCurveName =
  | "silkOut"
  | "velvetInOut"
  | "liquidGlide"
  | "magneticSnap"
  | "whisperExit"
  | "editorialCalm"
  | "whipSilk"
  | "appleDecel";

/**
 * Asymmetric silky motion curves calibrated for 60fps flagship UI & product reels.
 * Fast, confident departure followed by a long velvety exponential settle.
 */
export const SILK_CURVES: Record<SilkCurveName, (t: number) => number> = {
  silkOut: Easing.bezier(0.16, 1.0, 0.3, 1.0),
  velvetInOut: Easing.bezier(0.45, 0.0, 0.15, 1.0),
  liquidGlide: Easing.bezier(0.32, 0.0, 0.12, 1.0),
  magneticSnap: Easing.bezier(0.22, 1.06, 0.36, 1.0),
  whisperExit: Easing.bezier(0.42, 0.0, 0.86, 0.28),
  editorialCalm: Easing.bezier(0.22, 1.0, 0.36, 1.0),
  whipSilk: Easing.bezier(0.74, 0.0, 0.18, 1.0),
  appleDecel: Easing.bezier(0.2, 0.9, 0.25, 1.0),
};

/**
 * Apple-spring physical presets (tuned for 60fps Remotion spring() physics).
 * Damping ratio zeta = damping / (2 * sqrt(stiffness * mass)).
 */
export const SILK_SPRINGS = {
  /** Critically damped (zeta ~ 0.99): zero bounce, liquid magnetic rest. */
  silkSettle: { damping: 28, stiffness: 210, mass: 0.95 },
  /** Authentic Apple Liquid Glass UI settle (zeta ~ 0.84, subtle ~1.8% overshoot). */
  appleUI: { damping: 25, stiffness: 260, mass: 0.85 },
  /** Snappy magnetic lock-in for cards, pills, and dock icons (zeta ~ 0.81). */
  magnetic: { damping: 24, stiffness: 280, mass: 0.78 },
  /** Tactile organic pop for badges, reactions, and toggles (zeta ~ 0.75). */
  liquidPop: { damping: 19, stiffness: 245, mass: 0.65 },
  /** Weighted luxury settle for full desktop windows & hero sheets (zeta ~ 1.06). */
  heavyGlass: { damping: 34, stiffness: 190, mass: 1.35 },
  /** Crisp Apple Watch Digital Crown / radial haptic detent tick. */
  crownDetent: { damping: 22, stiffness: 360, mass: 0.55 },
} as const;

export type SilkSpringName = keyof typeof SILK_SPRINGS;

export interface SilkProgressOptions {
  /** Trigger frame (in current composition fps). */
  startFrame: number;
  /** Duration in frames (ignored if `springPreset` is set unless `durationSec` is used). Default ~0.42s. */
  durationFrames?: number;
  /** Optional fps-independent duration in seconds (overrides `durationFrames`). */
  durationSec?: number;
  /** Named asymmetric curve (default `"silkOut"`). */
  curve?: SilkCurveName;
  /** Optional spring preset; when set, drives motion with Remotion's deterministic `spring()`. */
  springPreset?: SilkSpringName;
  /** Optional micro-anticipation pull-back frames before `startFrame` (e.g. 3..6 at 60fps). */
  anticipationFrames?: number;
  /** Normalized opposite dip depth during anticipation (default 0.045). */
  anticipationDepth?: number;
}

export interface SilkMotionSample {
  /** Raw motion value (may dip slightly <0 during anticipation or >1 on magnetic overshoot). */
  value: number;
  /** Strictly clamped [0, 1] safe for opacity, clipPath, and color interpolation. */
  clamped: number;
  /** Normalized per-frame velocity (scaled to 30fps-equivalent units so energy thresholds stay fps-invariant). */
  velocity: number;
  /** 0..1 envelope peaking at maximum speed (drives subtle transient shimmer or shutter blur). */
  motionEnergy: number;
  /** True once frame reaches startFrame - anticipationFrames. */
  started: boolean;
  /** True once motion has visually settled at rest. */
  settled: boolean;
}

function evalRawProgress(
  frame: number,
  fps: number,
  opts: SilkProgressOptions
): number {
  const safeFps = Math.max(1, fps);
  const antFrames = Math.max(0, opts.anticipationFrames ?? 0);
  const antDepth = opts.anticipationDepth ?? 0.045;
  const local = frame - opts.startFrame;

  if (antFrames > 0 && local < 0 && local >= -antFrames) {
    const u = (local + antFrames) / antFrames; // 0..1 leading into startFrame
    // Smooth half-sine pull-back dipping to -antDepth around u=0.65 then springing into 0
    return -antDepth * Math.sin(u * Math.PI);
  }

  if (local < 0) {
    return 0;
  }

  if (opts.springPreset) {
    return spring({
      frame: local,
      fps: safeFps,
      config: SILK_SPRINGS[opts.springPreset],
    });
  }

  const durFrames = Math.max(
    1,
    opts.durationSec !== undefined
      ? Math.round(opts.durationSec * safeFps)
      : (opts.durationFrames ?? Math.round(0.42 * safeFps))
  );
  const t = Math.max(0, Math.min(1, local / durFrames));
  const ease = SILK_CURVES[opts.curve ?? "silkOut"];
  return ease(t);
}

/**
 * Deterministic silky motion evaluator returning eased progress, clamped progress,
 * fps-normalized instantaneous velocity, and motion energy envelope.
 */
export function silkProgress(
  frame: number,
  fps: number,
  opts: SilkProgressOptions
): SilkMotionSample {
  const safeFps = Math.max(1, fps);
  const antFrames = Math.max(0, opts.anticipationFrames ?? 0);
  const started = frame >= opts.startFrame - antFrames;

  if (!started) {
    return {
      value: 0,
      clamped: 0,
      velocity: 0,
      motionEnergy: 0,
      started: false,
      settled: false,
    };
  }

  const value = evalRawProgress(frame, safeFps, opts);
  const prev = evalRawProgress(frame - 1, safeFps, opts);
  // Normalize velocity to 30fps-equivalent units so 30fps and 60fps behave identically
  const velocity = (value - prev) * (safeFps / 30);
  const clamped = Math.max(0, Math.min(1, value));
  const motionEnergy = Math.max(0, Math.min(1, Math.abs(velocity) * 7.5));
  const settled =
    frame > opts.startFrame &&
    Math.abs(1 - value) < 0.002 &&
    Math.abs(velocity) < 0.002;

  return {
    value,
    clamped,
    velocity,
    motionEnergy,
    started,
    settled,
  };
}

export interface SilkEnterOptions extends SilkProgressOptions {
  fromY?: number;
  fromX?: number;
  fromScale?: number;
  /** Optional subtle 2.5D pitch tilt in degrees (e.g. 5deg). */
  fromRotateX?: number;
  /** Optional subtle roll in degrees. */
  fromRotateDeg?: number;
  /** Element-scoped transient blur in px (automatically dropped when < 0.15px). Keep <= 8px. */
  fromBlurPx?: number;
  origin?: string;
}

/**
 * GPU-composited silky entrance using translate3d + scale + optional 2.5D tilt
 * + auto-dropping transient micro-blur.
 */
export function silkEnter(
  frame: number,
  fps: number,
  opts: SilkEnterOptions
): CSSProperties {
  const sample = silkProgress(frame, fps, opts);
  const fromY = opts.fromY ?? 26;
  const fromX = opts.fromX ?? 0;
  const fromScale = opts.fromScale ?? 0.965;
  const fromRotateX = opts.fromRotateX ?? 0;
  const fromRotateDeg = opts.fromRotateDeg ?? 0;
  const fromBlurPx = Math.min(10, Math.max(0, opts.fromBlurPx ?? 0));

  if (!sample.started) {
    return {
      opacity: 0,
      transform: `translate3d(${fromX}px, ${fromY}px, 0) scale(${fromScale})`,
      transformOrigin: opts.origin ?? "50% 50%",
    };
  }

  const inv = 1 - sample.value;
  const x = fromX * inv;
  const y = fromY * inv;
  const scale = fromScale + (1 - fromScale) * sample.value;
  const rotX = fromRotateX * inv;
  const rotZ = fromRotateDeg * inv;

  const opacity = interpolate(sample.clamped, [0, 0.42], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SILK_CURVES.editorialCalm,
  });

  const blurPx = fromBlurPx * (1 - sample.clamped);

  const transforms: string[] = [
    `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`,
    `scale(${scale.toFixed(4)})`,
  ];
  if (Math.abs(rotX) > 0.01) transforms.push(`rotateX(${rotX.toFixed(2)}deg)`);
  if (Math.abs(rotZ) > 0.01) transforms.push(`rotate(${rotZ.toFixed(2)}deg)`);

  return {
    opacity,
    transform: transforms.join(" "),
    transformOrigin: opts.origin ?? "50% 50%",
    filter: blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
  };
}

export interface SilkExitOptions {
  startFrame: number;
  durationFrames?: number;
  durationSec?: number;
  toY?: number;
  toX?: number;
  toScale?: number;
  toBlurPx?: number;
}

/**
 * Silky accelerating departure (replaces flat linear sceneFadeOut).
 */
export function silkExit(
  frame: number,
  fps: number,
  opts: SilkExitOptions
): CSSProperties {
  if (frame < opts.startFrame) {
    return {};
  }
  const sample = silkProgress(frame, fps, {
    startFrame: opts.startFrame,
    durationFrames: opts.durationFrames,
    durationSec: opts.durationSec ?? (opts.durationFrames === undefined ? 0.28 : undefined),
    curve: "whisperExit",
  });

  const p = sample.clamped;
  const x = (opts.toX ?? 0) * p;
  const y = (opts.toY ?? -16) * p;
  const scale = 1 + ((opts.toScale ?? 0.97) - 1) * p;
  const blurPx = Math.min(8, Math.max(0, opts.toBlurPx ?? 0)) * p;
  const opacity = Math.max(0, 1 - p);

  return {
    opacity,
    transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
    filter: blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
  };
}

export interface OrganicBreathSample {
  x: number;
  y: number;
  rotateDeg: number;
  scale: number;
  /** 0..1 slowly drifting ambient sheen phase for SpecularGlassCard glints. */
  lightPhase: number;
}

/**
 * Irrational-ratio 3-harmonic deterministic breathing (1 : phi : 1+sqrt(2)).
 * Keeps held cards and wallpapers subtly alive without mechanical sine-loop monotony.
 */
export function organicBreath(
  frame: number,
  fps: number,
  opts: {
    ampY?: number;
    ampX?: number;
    ampRotateDeg?: number;
    ampScale?: number;
    speed?: number;
    seed?: number;
  } = {}
): OrganicBreathSample {
  const safeFps = Math.max(1, fps);
  const speed = opts.speed ?? 1.0;
  const seed = opts.seed ?? 0;
  const t = (frame / safeFps) * 0.84 * speed + seed * 2.399963;

  const hY =
    0.62 * Math.sin(t) +
    0.28 * Math.sin(t * 1.6180339 + 1.1) +
    0.1 * Math.cos(t * 2.4142135 + 2.7);
  const hX =
    0.58 * Math.cos(t * 0.78 + 0.6) +
    0.42 * Math.sin(t * 1.3247179 + 1.9);
  const hRot =
    0.65 * Math.sin(t * 0.67 + 0.4) +
    0.35 * Math.cos(t * 1.4142135 + 2.1);
  const hScale =
    0.7 * Math.sin(t * 0.55 + 1.2) +
    0.3 * Math.cos(t * 1.19 + 0.5);
  const lightPhase =
    0.5 + 0.5 * Math.sin(t * 0.45 + 0.3 * Math.cos(t * 0.73));

  return {
    x: hX * (opts.ampX ?? 2.2),
    y: hY * (opts.ampY ?? 4.5),
    rotateDeg: hRot * (opts.ampRotateDeg ?? 0.35),
    scale: 1 + hScale * (opts.ampScale ?? 0.006),
    lightPhase,
  };
}

export type StaggerPattern = "linear" | "accel" | "decel" | "centerOut" | "edgesIn";

/**
 * Non-linear cascade frame scheduler so groups feel musically choreographed.
 * `"decel"` fires early items briskly and gives final items gentle breathing room.
 */
export function staggerSchedule(
  index: number,
  count: number,
  opts: {
    startFrame: number;
    totalSpreadFrames?: number;
    stepFrames?: number;
    pattern?: StaggerPattern;
  }
): number {
  if (count <= 1) return Math.round(opts.startFrame);
  const clampedIdx = Math.max(0, Math.min(count - 1, index));
  const spread =
    opts.totalSpreadFrames ?? Math.max(1, (opts.stepFrames ?? 4) * (count - 1));
  const pattern = opts.pattern ?? "decel";

  const u = clampedIdx / (count - 1);
  let mapped = u;
  switch (pattern) {
    case "accel":
      mapped = u * u;
      break;
    case "decel":
      mapped = 1 - (1 - u) * (1 - u);
      break;
    case "centerOut": {
      const center = (count - 1) / 2;
      mapped = center > 0 ? Math.abs(clampedIdx - center) / center : 0;
      break;
    }
    case "edgesIn": {
      const center = (count - 1) / 2;
      mapped = center > 0 ? 1 - Math.abs(clampedIdx - center) / center : 0;
      break;
    }
    case "linear":
    default:
      mapped = u;
      break;
  }

  return Math.round(opts.startFrame + mapped * spread);
}

export interface ArcBezierSample {
  x: number;
  y: number;
  angleDeg: number;
  tangentX: number;
  tangentY: number;
}

function evalCubicRaw(
  t: number,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number]
): [number, number] {
  const inv = 1 - t;
  const inv2 = inv * inv;
  const inv3 = inv2 * inv;
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    inv3 * p0[0] + 3 * inv2 * t * p1[0] + 3 * inv * t2 * p2[0] + t3 * p3[0],
    inv3 * p0[1] + 3 * inv2 * t * p1[1] + 3 * inv * t2 * p2[1] + t3 * p3[1],
  ];
}

/**
 * Arc-length-reparameterized cubic Bezier sampler (64-segment cumulative LUT).
 * Eliminates parametric bunching so cursors and gliding cards obey physical distance curves.
 */
export function sampleArcBezier(
  u: number,
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  segments = 64
): ArcBezierSample {
  const clampedU = Math.max(0, Math.min(1, u));
  const steps = Math.max(8, segments);
  const cumLen = new Float64Array(steps + 1);
  let prev = p0;
  for (let i = 1; i <= steps; i++) {
    const pt = evalCubicRaw(i / steps, p0, p1, p2, p3);
    cumLen[i] = cumLen[i - 1] + Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
    prev = pt;
  }

  const totalLen = cumLen[steps];
  let paramT = clampedU;
  if (totalLen > 1e-6) {
    const targetLen = clampedU * totalLen;
    let lo = 0;
    let hi = steps;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] < targetLen) lo = mid + 1;
      else hi = mid;
    }
    const idx = Math.max(1, lo);
    const segLen = cumLen[idx] - cumLen[idx - 1];
    const frac = segLen > 1e-6 ? (targetLen - cumLen[idx - 1]) / segLen : 0;
    paramT = (idx - 1 + frac) / steps;
  }

  const [x, y] = evalCubicRaw(paramT, p0, p1, p2, p3);
  const inv = 1 - paramT;
  const dx =
    3 * inv * inv * (p1[0] - p0[0]) +
    6 * inv * paramT * (p2[0] - p1[0]) +
    3 * paramT * paramT * (p3[0] - p2[0]);
  const dy =
    3 * inv * inv * (p1[1] - p0[1]) +
    6 * inv * paramT * (p2[1] - p1[1]) +
    3 * paramT * paramT * (p3[1] - p2[1]);
  const mag = Math.hypot(dx, dy) || 1;

  return {
    x,
    y,
    angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    tangentX: dx / mag,
    tangentY: dy / mag,
  };
}

/**
 * Convenience curved-arc sampler between two 2D points with perpendicular `bowPx` curvature.
 * Ideal for organic human cursor travel between UI targets.
 */
export function sampleCurvedTravel(
  u: number,
  from: [number, number],
  to: [number, number],
  bowPx = 42
): ArcBezierSample {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  // Perpendicular unit vector
  const nx = -dy / len;
  const ny = dx / len;

  const p1: [number, number] = [
    from[0] + dx * 0.33 + nx * bowPx,
    from[1] + dy * 0.33 + ny * bowPx,
  ];
  const p2: [number, number] = [
    from[0] + dx * 0.72 + nx * bowPx * 0.68,
    from[1] + dy * 0.72 + ny * bowPx * 0.68,
  ];
  return sampleArcBezier(u, from, p1, p2, to);
}

export interface MagneticAssembleSample {
  x: number;
  y: number;
  scale: number;
  rotateDeg: number;
  opacity: number;
  motionEnergy: number;
}

/**
 * Signature Miles Holden Beat 1 / Beat 7 magnetic orbital convergence or burst.
 * Swirls floating icons/badges along a decaying logarithmic spiral into `(0, 0)` (or outward if `mode: "explode"`).
 */
export function magneticAssemble(
  frame: number,
  fps: number,
  opts: {
    startFrame: number;
    durationFrames?: number;
    durationSec?: number;
    startRadius: number;
    startAngleDeg: number;
    swirlDeg?: number;
    mode?: "assemble" | "resolve";
    curve?: SilkCurveName;
  }
): MagneticAssembleSample {
  const sample = silkProgress(frame, fps, {
    startFrame: opts.startFrame,
    durationFrames: opts.durationFrames,
    durationSec: opts.durationSec ?? (opts.durationFrames === undefined ? 0.65 : undefined),
    curve: opts.curve ?? "velvetInOut",
  });

  const p = sample.clamped;
  const factor = opts.mode === "resolve" ? p : 1 - p;
  const radius = opts.startRadius * factor;
  const swirl = (opts.swirlDeg ?? 68) * factor;
  const angleRad = ((opts.startAngleDeg + swirl) * Math.PI) / 180;

  const x = Math.cos(angleRad) * radius;
  const y = Math.sin(angleRad) * radius;
  const scale = opts.mode === "resolve" ? 1 - p * 0.72 : 0.48 + p * 0.52;
  const opacity =
    opts.mode === "resolve"
      ? interpolate(p, [0.55, 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(p, [0, 0.25, 0.88, 1], [0, 1, 1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });

  return {
    x,
    y,
    scale,
    rotateDeg: swirl * 0.35,
    opacity,
    motionEnergy: sample.motionEnergy,
  };
}

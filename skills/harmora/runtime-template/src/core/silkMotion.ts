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
  /** Disney 3D recoil gimbal settle (zeta ~ 0.72: tactile damped weight, zero rubber bounce). */
  gimbalRecoil: { damping: 21, stiffness: 220, mass: 1.0 },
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
  fromZ?: number;
  fromScale?: number;
  /** Optional subtle 2.5D pitch tilt in degrees (e.g. 5deg). */
  fromRotateX?: number;
  /** Optional subtle 2.5D yaw tilt in degrees. */
  fromRotateY?: number;
  /** Optional subtle roll in degrees. */
  fromRotateDeg?: number;
  /** Element-scoped transient blur in px (automatically dropped when < 0.15px). Keep <= 8px. */
  fromBlurPx?: number;
  origin?: string;
}

/**
 * GPU-composited silky entrance using translate3d + scale + optional 3D tilt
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
  const fromZ = opts.fromZ ?? 0;
  const fromScale = opts.fromScale ?? 0.965;
  const fromRotateX = opts.fromRotateX ?? 0;
  const fromRotateY = opts.fromRotateY ?? 0;
  const fromRotateDeg = opts.fromRotateDeg ?? 0;
  const fromBlurPx = Math.min(10, Math.max(0, opts.fromBlurPx ?? 0));

  if (!sample.started) {
    return {
      opacity: 0,
      transform: `translate3d(${fromX}px, ${fromY}px, ${fromZ}px) scale(${fromScale})`,
      transformOrigin: opts.origin ?? "50% 50%",
    };
  }

  const inv = 1 - sample.value;
  const x = fromX * inv;
  const y = fromY * inv;
  const z = fromZ * inv;
  const scale = fromScale + (1 - fromScale) * sample.value;
  const rotX = fromRotateX * inv;
  const rotY = fromRotateY * inv;
  const rotZ = fromRotateDeg * inv;

  const opacity = interpolate(sample.clamped, [0, 0.42], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SILK_CURVES.editorialCalm,
  });

  const blurPx = fromBlurPx * (1 - sample.clamped);

  const transforms: string[] = [
    `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px)`,
    `scale(${scale.toFixed(4)})`,
  ];
  if (Math.abs(rotX) > 0.01) transforms.push(`rotateX(${rotX.toFixed(2)}deg)`);
  if (Math.abs(rotY) > 0.01) transforms.push(`rotateY(${rotY.toFixed(2)}deg)`);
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
  toZ?: number;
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
  const z = (opts.toZ ?? 0) * p;
  const scale = 1 + ((opts.toScale ?? 0.97) - 1) * p;
  const blurPx = Math.min(8, Math.max(0, opts.toBlurPx ?? 0)) * p;
  const opacity = Math.max(0, 1 - p);

  return {
    opacity,
    transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) scale(${scale.toFixed(4)})`,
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
 * Swirls floating icons/badges along a decaying logarithmic spiral into `(0, 0)` (or outward if `mode: "resolve"`).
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

// ============================================================================
// DISNEY 12-PRINCIPLES 3D PHYSICS: INERTIAL FOLLOW, IMPACT RECOIL 3D & FILAMENTS
// ============================================================================

export interface ParentPoseSample {
  x?: number;
  y?: number;
  z?: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  scale?: number;
}

export interface InertialFollowOptions {
  /**
   * Lag behind parent card acceleration in 60fps-reference frames (default 4f = 3..5f sweet spot).
   * Automatically scaled when running at non-60fps so physical lag duration stays constant (~66ms).
   */
  lagFrames?: number;
  /** How strongly inner content trails parent travel (0..1, default 0.36). */
  followStrength?: number;
  /** Subtle damped follow-through settle when parent decelerates (0..0.5, default 0.16). */
  overshoot?: number;
  /** Clamp max local translation offset in px so text never clips its card padding (default 22). */
  maxOffsetPx?: number;
  /** Clamp max local micro-tilt in degrees (default 3.5). */
  maxTiltDeg?: number;
  /**
   * Direct parent pose evaluator `(evalFrame) => { x, y, z, rotateX, rotateY, scale }`.
   * Provide either `sampleParent` OR `parentMotion` + `displacement`.
   */
  sampleParent?: (evalFrame: number) => ParentPoseSample;
  /** Convenience shorthand: drive inertial lag directly from a parent `SilkProgressOptions`. */
  parentMotion?: SilkProgressOptions;
  /** Total parent displacement when using `parentMotion` shorthand (e.g. `{ y: -28, x: 40 }`). */
  displacement?: { x?: number; y?: number; z?: number; rotateX?: number; rotateY?: number };
}

export interface InertialFollowSample {
  x: number;
  y: number;
  z: number;
  rotateX: number;
  rotateY: number;
  /** 0..1 instantaneous inertial deflection energy. */
  energy: number;
  /** Ready-to-spread GPU transform style for inner card content (text, badges, icons). */
  style: CSSProperties;
}

function clampSigned(v: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, v));
}

/**
 * Disney Principle #5 (Follow-Through & Overlapping Action):
 * Inner text, badges, and icons lag `3–5f` behind their parent card's acceleration and
 * settle with subtle organic damped follow-through — returning exact zero offset at rest.
 */
export function inertialFollow(
  frame: number,
  fps: number,
  opts: InertialFollowOptions
): InertialFollowSample {
  const safeFps = Math.max(1, fps);
  const refLag = Math.max(1, Math.min(12, opts.lagFrames ?? 4));
  const lag = Math.max(1, Math.round(refLag * (safeFps / 60)));
  const strength = Math.max(0, Math.min(1, opts.followStrength ?? 0.36));
  const overshoot = Math.max(0, Math.min(0.5, opts.overshoot ?? 0.16));
  const maxPx = Math.max(1, opts.maxOffsetPx ?? 22);
  const maxTilt = Math.max(0.2, opts.maxTiltDeg ?? 3.5);

  const evalParent = (f: number): Required<ParentPoseSample> => {
    if (opts.sampleParent) {
      const p = opts.sampleParent(f);
      return {
        x: p.x ?? 0,
        y: p.y ?? 0,
        z: p.z ?? 0,
        rotateX: p.rotateX ?? 0,
        rotateY: p.rotateY ?? 0,
        rotateZ: p.rotateZ ?? 0,
        scale: p.scale ?? 1,
      };
    }
    if (opts.parentMotion) {
      const p = silkProgress(f, safeFps, opts.parentMotion).value;
      const d = opts.displacement ?? {};
      return {
        x: (d.x ?? 0) * p,
        y: (d.y ?? 0) * p,
        z: (d.z ?? 0) * p,
        rotateX: (d.rotateX ?? 0) * p,
        rotateY: (d.rotateY ?? 0) * p,
        rotateZ: 0,
        scale: 1,
      };
    }
    return { x: 0, y: 0, z: 0, rotateX: 0, rotateY: 0, rotateZ: 0, scale: 1 };
  };

  const curr = evalParent(frame);
  const prev = evalParent(frame - 1);
  const lagged = evalParent(frame - lag);
  const laggedPrev = evalParent(frame - lag - 1);
  const settledTail = evalParent(frame - Math.round(lag * 1.85));

  const velScale = safeFps / 60;
  const computeAxis = (
    c: number,
    p: number,
    l: number,
    lp: number,
    st: number
  ): number => {
    const currVel = (c - p) * velScale;
    const lagVel = (l - lp) * velScale;
    // Primary lag behind moving parent + secondary follow-through carry when parent brakes
    const primaryLag = (l - c) * strength;
    const followCarry = (lagVel - currVel) * (lag * overshoot * 0.9);
    const tailDamp = (st - l) * (overshoot * 0.22);
    return primaryLag + followCarry - tailDamp;
  };

  const x = clampSigned(computeAxis(curr.x, prev.x, lagged.x, laggedPrev.x, settledTail.x), maxPx);
  const y = clampSigned(computeAxis(curr.y, prev.y, lagged.y, laggedPrev.y, settledTail.y), maxPx);
  const z = clampSigned(computeAxis(curr.z, prev.z, lagged.z, laggedPrev.z, settledTail.z), maxPx * 0.8);

  const rotateX = clampSigned(
    computeAxis(curr.rotateX, prev.rotateX, lagged.rotateX, laggedPrev.rotateX, settledTail.rotateX) * 0.55 -
      y * 0.045,
    maxTilt
  );
  const rotateY = clampSigned(
    computeAxis(curr.rotateY, prev.rotateY, lagged.rotateY, laggedPrev.rotateY, settledTail.rotateY) * 0.55 +
      x * 0.045,
    maxTilt
  );

  const mag = Math.hypot(x, y, z * 0.5);
  const energy = Math.max(0, Math.min(1, mag / maxPx));

  const parts: string[] = [];
  if (Math.abs(x) > 0.03 || Math.abs(y) > 0.03 || Math.abs(z) > 0.03) {
    parts.push(`translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px)`);
  }
  if (Math.abs(rotateX) > 0.02) {
    parts.push(`rotateX(${rotateX.toFixed(2)}deg)`);
  }
  if (Math.abs(rotateY) > 0.02) {
    parts.push(`rotateY(${rotateY.toFixed(2)}deg)`);
  }

  return {
    x,
    y,
    z,
    rotateX,
    rotateY,
    energy,
    style: parts.length > 0 ? { transform: parts.join(" ") } : {},
  };
}

export interface ImpactRecoil3DOptions {
  /** Frame when the button click occurs (`"press"`) or filament/impulse lands (`"receive"`). */
  triggerFrame: number;
  /** `"press"` depresses a clicked card along -Z; `"receive"` rocks a struck card with damped 3D recoil. */
  mode?: "press" | "receive";
  /** Overall physical force scalar (0..2, default 1.0). */
  strength?: number;
  /** Peak -Z depression / knockback in px (default 20 press / 26 receive). */
  depthPx?: number;
  /** Peak damped gimbal rock angle in degrees (default 4.5 press / 8.5 receive). */
  maxTiltDeg?: number;
  /**
   * Direction in degrees that the incoming impulse travels toward this card
   * (0 = left-to-right, 90 = top-to-bottom, 180 = right-to-left, -90 = bottom-to-top).
   */
  incomingAngleDeg?: number;
  /** Optional normalized click/impact point on card surface `[-1..1, -1..1]` for off-center torque. */
  hitOffsetNorm?: [number, number];
  /** Optional secondary specular flash decay duration in seconds (default 0.28s). */
  flashDurationSec?: number;
}

export interface ImpactRecoil3DSample {
  translateX: number;
  translateY: number;
  translateZ: number;
  rotateX: number;
  rotateY: number;
  scale: number;
  /** 0..1 crisp specular bevel rim catchlight ignition (wire to `<SpecularGlassCard recoilFlash={...} />`). */
  rimFlash: number;
  /** 0..1 instantaneous recoil energy envelope. */
  energy: number;
  /** Ready-to-use CSS 3D transform string. */
  transform: string;
}

/**
 * Disney 3D Tactile Cause-and-Effect Physics:
 * - `"press"`: Physically depresses a clicked card along `-Z`, adds subtle press torque & spring rebound.
 * - `"receive"`: Physically rocks a receiving card with damped `rotateX/rotateY` recoil + `-Z` knockback + rim specular flash when struck by a `lightFilamentPulse` arc!
 */
export function impactRecoil3D(
  frame: number,
  fps: number,
  opts: ImpactRecoil3DOptions
): ImpactRecoil3DSample {
  const safeFps = Math.max(1, fps);
  const dt = frame - opts.triggerFrame;
  if (dt < 0) {
    return {
      translateX: 0,
      translateY: 0,
      translateZ: 0,
      rotateX: 0,
      rotateY: 0,
      scale: 1,
      rimFlash: 0,
      energy: 0,
      transform: "none",
    };
  }

  const mode = opts.mode ?? "receive";
  const strength = Math.max(0, Math.min(2.5, opts.strength ?? 1.0));
  const depthPx = opts.depthPx ?? (mode === "press" ? 20 : 26);
  const maxTiltDeg = opts.maxTiltDeg ?? (mode === "press" ? 4.5 : 8.5);
  const flashDur = Math.max(0.08, opts.flashDurationSec ?? 0.28);
  const [hitX, hitY] = opts.hitOffsetNorm ?? [0, 0];
  const rad = ((opts.incomingAngleDeg ?? 0) * Math.PI) / 180;

  const tSec = dt / safeFps;
  if (tSec > 1.6 || strength <= 0.001) {
    return {
      translateX: 0,
      translateY: 0,
      translateZ: 0,
      rotateX: 0,
      rotateY: 0,
      scale: 1,
      rimFlash: 0,
      energy: 0,
      transform: "none",
    };
  }

  let translateX = 0;
  let translateY = 0;
  let translateZ = 0;
  let rotateX = 0;
  let rotateY = 0;
  let scale = 1;
  let rimFlash = 0;
  let energy = 0;

  if (mode === "press") {
    // Crisp tactile button press along -Z (~42ms attack, damped luxury spring return)
    const attack = Math.min(1, tSec / 0.042);
    const decay = Math.exp(-Math.max(0, tSec - 0.032) * 11.2);
    const depress = attack * decay;
    const rebound = Math.sin(tSec * 19.0) * Math.exp(-tSec * 11.5) * 0.14;

    translateZ = (-depthPx * depress + depthPx * rebound) * strength;
    scale = 1 - 0.018 * depress * strength + 0.004 * rebound * strength;
    rotateY = hitX * maxTiltDeg * depress * strength;
    rotateX = -hitY * maxTiltDeg * depress * strength;
    rimFlash = Math.min(1, Math.min(1, tSec / 0.028) * Math.exp(-tSec / (flashDur * 0.42))) * strength;
    energy = Math.min(1, depress * strength);
  } else {
    // Incoming 3D filament strike: crisp knockback along -Z + damped gimbal rock along impulse vector
    const attack = Math.min(1, tSec / 0.028);
    const knock = attack * Math.exp(-Math.max(0, tSec - 0.022) * 9.2);
    const rockWave = Math.sin(tSec * 16.5) * Math.exp(-tSec * 7.2) * Math.min(1, tSec / 0.022);
    const combinedTilt = knock * 0.62 + rockWave * 0.68;

    const dirX = Math.cos(rad);
    const dirY = Math.sin(rad);

    translateX = dirX * 9.5 * knock * strength;
    translateY = dirY * 9.5 * knock * strength;
    translateZ = (-depthPx * knock + depthPx * rockWave * 0.18) * strength;
    // Receiving impulse from left (dirX > 0) pushes left edge back -> positive rotateY
    rotateY = (dirX * maxTiltDeg * combinedTilt + hitX * maxTiltDeg * 0.35 * knock) * strength;
    rotateX = (-dirY * maxTiltDeg * combinedTilt - hitY * maxTiltDeg * 0.35 * knock) * strength;
    scale = 1 - 0.012 * knock * strength + 0.008 * Math.max(0, -rockWave) * strength;
    rimFlash = Math.min(1, Math.min(1, tSec / 0.018) * Math.exp(-tSec / (flashDur * 0.48))) * strength;
    energy = Math.min(1, (knock * 0.7 + Math.abs(rockWave) * 0.45) * strength);
  }

  const parts: string[] = [];
  if (Math.abs(translateX) > 0.03 || Math.abs(translateY) > 0.03 || Math.abs(translateZ) > 0.03) {
    parts.push(
      `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, ${translateZ.toFixed(2)}px)`
    );
  }
  if (Math.abs(rotateX) > 0.015) parts.push(`rotateX(${rotateX.toFixed(2)}deg)`);
  if (Math.abs(rotateY) > 0.015) parts.push(`rotateY(${rotateY.toFixed(2)}deg)`);
  if (Math.abs(scale - 1) > 0.0004) parts.push(`scale(${scale.toFixed(4)})`);

  return {
    translateX,
    translateY,
    translateZ,
    rotateX,
    rotateY,
    scale,
    rimFlash: Math.max(0, Math.min(1, rimFlash)),
    energy: Math.max(0, Math.min(1, energy)),
    transform: parts.length > 0 ? parts.join(" ") : "none",
  };
}

export interface ArcBezier3DSample {
  x: number;
  y: number;
  z: number;
  tangentX: number;
  tangentY: number;
  tangentZ: number;
  angle2DDeg: number;
}

function evalCubic3DRaw(
  t: number,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number]
): [number, number, number] {
  const inv = 1 - t;
  const inv2 = inv * inv;
  const inv3 = inv2 * inv;
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    inv3 * p0[0] + 3 * inv2 * t * p1[0] + 3 * inv * t2 * p2[0] + t3 * p3[0],
    inv3 * p0[1] + 3 * inv2 * t * p1[1] + 3 * inv * t2 * p2[1] + t3 * p3[1],
    inv3 * p0[2] + 3 * inv2 * t * p1[2] + 3 * inv * t2 * p2[2] + t3 * p3[2],
  ];
}

/**
 * Arc-length-reparameterized 3D cubic Bezier sampler (48-segment LUT).
 * Keeps 3D light filaments & orbital camera trails moving at exact physical speed.
 */
export function sampleArcBezier3D(
  u: number,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  segments = 48
): ArcBezier3DSample {
  const clampedU = Math.max(0, Math.min(1, u));
  const steps = Math.max(8, segments);
  const cumLen = new Float64Array(steps + 1);
  let prev = p0;
  for (let i = 1; i <= steps; i++) {
    const pt = evalCubic3DRaw(i / steps, p0, p1, p2, p3);
    cumLen[i] =
      cumLen[i - 1] +
      Math.hypot(pt[0] - prev[0], pt[1] - prev[1], pt[2] - prev[2]);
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

  const [x, y, z] = evalCubic3DRaw(paramT, p0, p1, p2, p3);
  const inv = 1 - paramT;
  const dx =
    3 * inv * inv * (p1[0] - p0[0]) +
    6 * inv * paramT * (p2[0] - p1[0]) +
    3 * paramT * paramT * (p3[0] - p2[0]);
  const dy =
    3 * inv * inv * (p1[1] - p0[1]) +
    6 * inv * paramT * (p2[1] - p1[1]) +
    3 * paramT * paramT * (p3[1] - p2[1]);
  const dz =
    3 * inv * inv * (p1[2] - p0[2]) +
    6 * inv * paramT * (p2[2] - p1[2]) +
    3 * paramT * paramT * (p3[2] - p2[2]);
  const mag = Math.hypot(dx, dy, dz) || 1;

  return {
    x,
    y,
    z,
    tangentX: dx / mag,
    tangentY: dy / mag,
    tangentZ: dz / mag,
    angle2DDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

export interface LightFilamentPoint3D {
  x: number;
  y: number;
  z: number;
  /** 0..1 normalized position along the active glowing comet (0 = tail, 1 = glowing head). */
  u: number;
  /** Tapered thickness multiplier along the filament (peaks near the head). */
  widthFactor: number;
  /** Optical fade alpha along the comet tail. */
  alpha: number;
}

export interface LightFilamentPulseOptions {
  /** 3D launch origin `[x, y, z]` in canvas/stage coordinates. */
  from: [number, number, number];
  /** 3D target arrival point `[x, y, z]` in canvas/stage coordinates. */
  to: [number, number, number];
  /** Launch frame (typically right on button click `impactRecoil3D` press frame). */
  startFrame: number;
  /** Travel duration in frames (default ~0.36s). */
  durationFrames?: number;
  /** Optional travel duration in seconds (overrides `durationFrames`). */
  durationSec?: number;
  /** Perpendicular 2D arc curvature in px (default 58). */
  bowPx?: number;
  /** Forward +Z 3D loft height in px so the energy filament arches toward the camera (default 110). */
  loftZ?: number;
  /** Normalized glowing tail length (0.12..0.65, default 0.34). */
  tailLength?: number;
  /** Motion easing curve along the arc (default `"whipSilk"`). */
  curve?: SilkCurveName;
  /** Number of rendered samples along the active pulse (default 18). */
  samples?: number;
  /** Extra tail fade-out frames after head arrives at target (default ~0.18s). */
  lingerFrames?: number;
}

export interface LightFilamentPulseSample {
  /** True while either the head or trailing tail is visible. */
  active: boolean;
  /** True once the filament head reaches the target card (`frame >= arrivalFrame`). */
  arrived: boolean;
  /** Exact frame when the filament head impacts the target card (pass to `impactRecoil3D.triggerFrame`!). */
  arrivalFrame: number;
  /** Arrival travel angle in degrees (pass to `impactRecoil3D.incomingAngleDeg`!). */
  arrivalImpactAngleDeg: number;
  /** 0..1 eased head position along the 3D Bezier curve. */
  headProgress: number;
  /** 0..1 eased tail position along the 3D Bezier curve. */
  tailProgress: number;
  /** Current 3D head coordinates. */
  headPoint: [number, number, number];
  /** Full guide curve control points `[p0, p1, p2, p3]` for subtle trace rendering. */
  controlPoints: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  /** Sampled 3D points along the active glowing energy comet (tail -> head). */
  points: LightFilamentPoint3D[];
}

/**
 * Evaluates a 3D Bezier energy filament arc launching from a clicked source card
 * and physically striking a receiving card at exact `arrivalFrame` & `arrivalImpactAngleDeg`.
 */
export function lightFilamentPulse(
  frame: number,
  fps: number,
  opts: LightFilamentPulseOptions
): LightFilamentPulseSample {
  const safeFps = Math.max(1, fps);
  const durFrames = Math.max(
    4,
    opts.durationSec !== undefined
      ? Math.round(opts.durationSec * safeFps)
      : (opts.durationFrames ?? Math.round(0.36 * safeFps))
  );
  const lingerFrames = Math.max(2, opts.lingerFrames ?? Math.round(0.18 * safeFps));
  const arrivalFrame = opts.startFrame + durFrames;

  const { from, to } = opts;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const len2D = Math.hypot(dx, dy) || 1;
  const nx = -dy / len2D;
  const ny = dx / len2D;
  const bow = opts.bowPx ?? 58;
  const loft = opts.loftZ ?? 110;

  const p1: [number, number, number] = [
    from[0] + dx * 0.32 + nx * bow,
    from[1] + dy * 0.32 + ny * bow,
    from[2] + dz * 0.32 + loft,
  ];
  const p2: [number, number, number] = [
    from[0] + dx * 0.72 + nx * bow * 0.62,
    from[1] + dy * 0.72 + ny * bow * 0.62,
    from[2] + dz * 0.72 + loft * 0.68,
  ];
  const controlPoints: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ] = [from, p1, p2, to];

  const arrivalTangent = sampleArcBezier3D(0.995, from, p1, p2, to, 24);
  const arrivalImpactAngleDeg = arrivalTangent.angle2DDeg;

  const local = frame - opts.startFrame;
  const totalWindow = durFrames + lingerFrames;
  if (local < 0 || local > totalWindow) {
    return {
      active: false,
      arrived: frame >= arrivalFrame,
      arrivalFrame,
      arrivalImpactAngleDeg,
      headProgress: local < 0 ? 0 : 1,
      tailProgress: local < 0 ? 0 : 1,
      headPoint: local < 0 ? from : to,
      controlPoints,
      points: [],
    };
  }

  const ease = SILK_CURVES[opts.curve ?? "whipSilk"];
  const rawHead = Math.max(0, Math.min(1, local / durFrames));
  const headProgress = ease(rawHead);

  const tailLen = Math.max(0.1, Math.min(0.7, opts.tailLength ?? 0.34));
  const tailRaw =
    local <= durFrames
      ? Math.max(0, rawHead - tailLen)
      : Math.min(1, (1 - tailLen) + ((local - durFrames) / lingerFrames) * tailLen);
  const tailProgress = ease(tailRaw);

  const sampleCount = Math.max(6, Math.min(36, Math.round(opts.samples ?? 18)));
  const span = Math.max(0.002, headProgress - tailProgress);
  const lingerFade =
    local > durFrames
      ? Math.max(0, 1 - (local - durFrames) / lingerFrames)
      : 1;

  const points: LightFilamentPoint3D[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const frac = i / sampleCount; // 0 = tail, 1 = head
    const u = Math.max(0, Math.min(1, tailProgress + frac * span));
    const s = sampleArcBezier3D(u, from, p1, p2, to, 36);
    const widthFactor = Math.pow(frac, 0.72);
    const alpha = Math.pow(frac, 1.35) * lingerFade;
    points.push({
      x: s.x,
      y: s.y,
      z: s.z,
      u: frac,
      widthFactor,
      alpha,
    });
  }

  const headSample = sampleArcBezier3D(headProgress, from, p1, p2, to, 36);

  return {
    active: lingerFade > 0.01 && span > 0.003,
    arrived: frame >= arrivalFrame,
    arrivalFrame,
    arrivalImpactAngleDeg,
    headProgress,
    tailProgress,
    headPoint: [headSample.x, headSample.y, headSample.z],
    controlPoints,
    points,
  };
}

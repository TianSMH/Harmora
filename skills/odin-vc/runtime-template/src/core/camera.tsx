import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, Easing, useCurrentFrame, useVideoConfig } from "remotion";
import { SILK_CURVES } from "./silkMotion";

export type CameraEasing =
  | "smooth"
  | "whip"
  | "linear"
  | "expoOut"
  | "expoInOut"
  | "whipSnap"
  | "cinematicPull"
  | "silkOut"
  | "velvetInOut"
  | "liquidGlide";

export type CameraCoordSpace = "1920x1080" | "canvas";

export interface CameraKeyframe {
  frame: number;
  x: number;
  y: number;
  z?: number;
  zoom: number;
  rotate?: number;
  rotateX?: number;
  rotateY?: number;
  focusDepth?: number;
  aperture?: number;
  easing?: CameraEasing;
}

export interface CameraState {
  x: number;
  y: number;
  z: number;
  zoom: number;
  rotate: number;
  rotateX: number;
  rotateY: number;
  focusDepth: number;
  aperture: number;
}

const DEFAULT_CAMERA: CameraState = {
  x: 0,
  y: 0,
  z: 0,
  zoom: 1,
  rotate: 0,
  rotateX: 0,
  rotateY: 0,
  focusDepth: 1,
  aperture: 0,
};

const CameraContext = createContext<CameraState>(DEFAULT_CAMERA);
const CameraCoordContext = createContext<CameraCoordSpace>("1920x1080");

export function useCamera(): CameraState {
  return useContext(CameraContext);
}

const EXPO_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EXPO_IN_OUT = Easing.bezier(0.87, 0, 0.13, 1);
const WHIP_SNAP = Easing.bezier(0.76, 0, 0.24, 1);
const CINEMATIC_PULL = Easing.bezier(0.22, 1, 0.36, 1);

function applyEase(t: number, mode: CameraEasing = "smooth"): number {
  const c = Math.max(0, Math.min(1, t));
  switch (mode) {
    case "linear":
      return c;
    case "whip":
      return c < 0.5
        ? 0.5 * Math.pow(2 * c, 3.2)
        : 1 - 0.5 * Math.pow(2 * (1 - c), 3.2);
    case "expoOut":
      return EXPO_OUT(c);
    case "expoInOut":
      return EXPO_IN_OUT(c);
    case "whipSnap":
      return WHIP_SNAP(c);
    case "cinematicPull":
      return CINEMATIC_PULL(c);
    case "silkOut":
      return SILK_CURVES.silkOut(c);
    case "velvetInOut":
      return SILK_CURVES.velvetInOut(c);
    case "liquidGlide":
      return SILK_CURVES.liquidGlide(c);
    case "smooth":
    default:
      return c * c * (3 - 2 * c);
  }
}

function keyframeToState(k: CameraKeyframe): CameraState {
  return {
    x: k.x,
    y: k.y,
    z: k.z ?? 0,
    zoom: k.zoom,
    rotate: k.rotate ?? 0,
    rotateX: k.rotateX ?? 0,
    rotateY: k.rotateY ?? 0,
    focusDepth: k.focusDepth ?? 1,
    aperture: k.aperture ?? 0,
  };
}

/**
 * C1-continuous Catmull-Rom / cubic Hermite scalar interpolation through keyframes
 * with configurable tension (0 = full Catmull-Rom, 1 = flat segment).
 */
function hermiteScalar(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t0: number,
  t1: number,
  t2: number,
  t3: number,
  u: number,
  tension: number
): number {
  const dt = Math.max(1e-4, t2 - t1);
  const scale = 1 - Math.max(0, Math.min(1, tension));
  const m1 =
    t1 > t0
      ? scale * 0.5 * ((p2 - p1) / dt + (p1 - p0) / Math.max(1e-4, t1 - t0)) * dt
      : scale * (p2 - p1) * 0.5;
  const m2 =
    t3 > t2
      ? scale * 0.5 * ((p3 - p2) / Math.max(1e-4, t3 - t2) + (p2 - p1) / dt) * dt
      : scale * (p2 - p1) * 0.5;

  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * p1 + h10 * m1 + h01 * p2 + h11 * m2;
}

function evaluateBasePath(
  frame: number,
  keyframes: CameraKeyframe[],
  interpolation: "segment" | "spline",
  splineTension: number
): CameraState {
  if (keyframes.length === 0) return { ...DEFAULT_CAMERA };
  if (keyframes.length === 1) return keyframeToState(keyframes[0]);
  if (frame <= keyframes[0].frame) return keyframeToState(keyframes[0]);
  if (frame >= keyframes[keyframes.length - 1].frame) {
    return keyframeToState(keyframes[keyframes.length - 1]);
  }

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const span = Math.max(1, b.frame - a.frame);
      const rawT = (frame - a.frame) / span;
      const sa = keyframeToState(a);
      const sb = keyframeToState(b);

      if (interpolation === "spline" && keyframes.length >= 3) {
        const kPrev = keyframes[Math.max(0, i - 1)];
        const kNext = keyframes[Math.min(keyframes.length - 1, i + 2)];
        const sp = keyframeToState(kPrev);
        const sn = keyframeToState(kNext);
        const u = b.easing ? applyEase(rawT, b.easing) : rawT;
        const evalField = (key: keyof CameraState): number =>
          hermiteScalar(
            sp[key],
            sa[key],
            sb[key],
            sn[key],
            kPrev.frame,
            a.frame,
            b.frame,
            kNext.frame,
            u,
            splineTension
          );
        return {
          x: evalField("x"),
          y: evalField("y"),
          z: evalField("z"),
          zoom: Math.max(0.15, evalField("zoom")),
          rotate: evalField("rotate"),
          rotateX: evalField("rotateX"),
          rotateY: evalField("rotateY"),
          focusDepth: evalField("focusDepth"),
          aperture: Math.max(0, evalField("aperture")),
        };
      }

      const e = applyEase(rawT, b.easing ?? "smooth");
      return {
        x: sa.x + (sb.x - sa.x) * e,
        y: sa.y + (sb.y - sa.y) * e,
        z: sa.z + (sb.z - sa.z) * e,
        zoom: sa.zoom + (sb.zoom - sa.zoom) * e,
        rotate: sa.rotate + (sb.rotate - sa.rotate) * e,
        rotateX: sa.rotateX + (sb.rotateX - sa.rotateX) * e,
        rotateY: sa.rotateY + (sb.rotateY - sa.rotateY) * e,
        focusDepth: sa.focusDepth + (sb.focusDepth - sa.focusDepth) * e,
        aperture: sa.aperture + (sb.aperture - sa.aperture) * e,
      };
    }
  }
  return keyframeToState(keyframes[keyframes.length - 1]);
}

export interface EvaluateCameraExtraOptions {
  interpolation?: "segment" | "spline";
  splineTension?: number;
  bankStrength?: number;
  softPulseFrames?: number[];
}

export function evaluateCamera(
  frame: number,
  keyframes: CameraKeyframe[],
  ambientDrift: boolean | "gentle3d" = true,
  impactFrames?: number[],
  shakeIntensity = 0,
  extra: EvaluateCameraExtraOptions = {}
): CameraState {
  const mode = extra.interpolation ?? "segment";
  const tension = extra.splineTension ?? 0.35;
  const base = evaluateBasePath(frame, keyframes, mode, tension);

  // Optional velocity-derived micro-banking (gives floating 2.5D UI tactile spatial weight)
  let bankRotZ = 0;
  let bankRotY = 0;
  const bankStrength = extra.bankStrength ?? 0;
  if (bankStrength > 0 && keyframes.length > 1) {
    const prev = evaluateBasePath(frame - 1, keyframes, mode, tension);
    const vx = base.x - prev.x;
    bankRotY = Math.max(-3.2, Math.min(3.2, vx * 0.085 * bankStrength));
    bankRotZ = Math.max(-0.9, Math.min(0.9, -vx * 0.022 * bankStrength));
  }

  // Hard impact shake (evaluated in the same normalized frame space as `frame`)
  let shakeX = 0;
  let shakeY = 0;
  let shakeRot = 0;
  if (impactFrames && impactFrames.length > 0 && shakeIntensity > 0) {
    for (let i = 0; i < impactFrames.length; i++) {
      const dt = frame - impactFrames[i];
      if (dt >= 0 && dt <= 16) {
        const decay = Math.exp(-dt * 0.28) * shakeIntensity;
        shakeX += Math.sin(dt * 3.7 + i * 2.1) * 18 * decay;
        shakeY += Math.cos(dt * 4.3 + i * 1.3) * 14 * decay;
        shakeRot += Math.sin(dt * 5.1 + i * 0.7) * 1.4 * decay;
      }
    }
  }

  // Soothing micro-zoom settle impulse (for choreo.cameraPulses)
  let softZoomBoost = 0;
  if (extra.softPulseFrames && extra.softPulseFrames.length > 0) {
    for (let i = 0; i < extra.softPulseFrames.length; i++) {
      const dt = frame - extra.softPulseFrames[i];
      if (dt >= 0 && dt <= 18) {
        const u = dt / 18;
        const env = Math.sin(Math.min(1, u * 3.2) * (Math.PI / 2)) * (1 - SILK_CURVES.silkOut(u));
        softZoomBoost = Math.max(softZoomBoost, env * 0.014);
      }
    }
  }

  if (!ambientDrift) {
    return {
      ...base,
      x: base.x + shakeX,
      y: base.y + shakeY,
      zoom: base.zoom + softZoomBoost,
      rotate: base.rotate + shakeRot + bankRotZ,
      rotateY: base.rotateY + bankRotY,
    };
  }

  const isGentle3d = ambientDrift === "gentle3d";
  const driftRotX = isGentle3d
    ? Math.sin(frame * 0.021) * 0.45 + Math.cos(frame * 0.034 + 1.1) * 0.2
    : 0;
  const driftRotY = isGentle3d
    ? Math.cos(frame * 0.018 + 0.5) * 0.65 + Math.sin(frame * 0.029 + 2.0) * 0.25
    : 0;

  return {
    ...base,
    x: base.x + Math.sin(frame * 0.032) * 5 + shakeX,
    y: base.y + Math.cos(frame * 0.024) * 3.5 + shakeY,
    zoom: base.zoom + Math.sin(frame * 0.021) * 0.006 + softZoomBoost,
    rotate: base.rotate + Math.sin(frame * 0.017) * 0.14 + shakeRot + bankRotZ,
    rotateX: base.rotateX + driftRotX,
    rotateY: base.rotateY + driftRotY + bankRotY,
  };
}

/**
 * Helper computing exact `{ x, y, zoom }` camera target coordinates to cleanly
 * frame a world-space rectangle inside the viewport (eliminates manual sign-flip math).
 */
export function focusOnRect(
  rect: { x: number; y: number; width: number; height: number },
  viewport: { width: number; height: number },
  opts: { paddingPx?: number; maxZoom?: number; minZoom?: number } = {}
): { x: number; y: number; zoom: number } {
  const pad = opts.paddingPx ?? 96;
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const availW = Math.max(1, viewport.width - pad * 2);
  const availH = Math.max(1, viewport.height - pad * 2);
  const rawZoom = Math.min(availW / Math.max(1, rect.width), availH / Math.max(1, rect.height));
  const zoom = Math.max(opts.minZoom ?? 0.5, Math.min(opts.maxZoom ?? 2.4, rawZoom));
  return {
    x: cx - viewport.width / 2,
    y: cy - viewport.height / 2,
    zoom,
  };
}

export interface CameraRigProps {
  keyframes: CameraKeyframe[];
  ambientDrift?: boolean | "gentle3d";
  /**
   * Frame rate in which `keyframes[].frame` are authored (default 30 for legacy scenes;
   * set equal to composition `fps`, e.g. 60, for native 60fps keyframes).
   */
  sourceFps?: number;
  /** Crash/beat shake trigger frames (authored in native composition `fps`!). */
  impactFrames?: number[];
  shakeIntensity?: number;
  /** Soothing micro-zoom settle frames (authored in native composition `fps`, e.g. `choreo.cameraPulses`). */
  softPulseFrames?: number[];
  /** `"spline"` enables C1-continuous Catmull-Rom gliding through 3+ keyframes. */
  interpolation?: "segment" | "spline";
  splineTension?: number;
  /** Velocity-coupled 2.5D spatial banking strength (0..1, e.g. 0.2). */
  bankStrength?: number;
  /**
   * Coordinate space for child `ParallaxLayer`s:
   * - `"canvas"`: native composition `width x height` (REQUIRED for clean 9:16 portrait 1080x1920!)
   * - `"1920x1080"`: legacy fixed landscape stage (default for backwards compatibility)
   */
  coordSpace?: CameraCoordSpace;
  perspectivePx?: number;
  children: ReactNode;
}

export const CameraRig = ({
  keyframes,
  ambientDrift = true,
  sourceFps = 30,
  impactFrames,
  shakeIntensity = 0,
  softPulseFrames,
  interpolation = "segment",
  splineTension = 0.35,
  bankStrength = 0,
  coordSpace = "1920x1080",
  perspectivePx = 1400,
  children,
}: CameraRigProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const safeFps = Math.max(1, fps);
  const frameRatio = sourceFps / safeFps;
  const evalFrame = frame * frameRatio;

  const sorted = useMemo(
    () => [...keyframes].sort((a, b) => a.frame - b.frame),
    [keyframes]
  );

  // Fix 60fps scaling bug: normalize native-fps impact & pulse frames into evalFrame space
  const scaledImpacts = useMemo(
    () => (impactFrames ? impactFrames.map((f) => f * frameRatio) : undefined),
    [impactFrames, frameRatio]
  );
  const scaledPulses = useMemo(
    () => (softPulseFrames ? softPulseFrames.map((f) => f * frameRatio) : undefined),
    [softPulseFrames, frameRatio]
  );

  const cam = evaluateCamera(evalFrame, sorted, ambientDrift, scaledImpacts, shakeIntensity, {
    interpolation,
    splineTension,
    bankStrength,
    softPulseFrames: scaledPulses,
  });

  return (
    <CameraCoordContext.Provider value={coordSpace}>
      <CameraContext.Provider value={cam}>
        <AbsoluteFill
          style={{
            overflow: "hidden",
            perspective: perspectivePx > 0 ? `${perspectivePx}px` : undefined,
          }}
        >
          {children}
        </AbsoluteFill>
      </CameraContext.Provider>
    </CameraCoordContext.Provider>
  );
};

export const ParallaxLayer = ({
  depth = 1,
  coordSpace,
  style,
  children,
}: {
  depth?: number;
  /** Optional per-layer coordinate space override. */
  coordSpace?: CameraCoordSpace;
  style?: CSSProperties;
  children: ReactNode;
}) => {
  const cam = useCamera();
  const inheritedSpace = useContext(CameraCoordContext);
  const activeSpace = coordSpace ?? inheritedSpace;
  const { width, height } = useVideoConfig();

  const isLegacyFixed = activeSpace === "1920x1080";
  const isPortrait = height > width;
  const portraitBaseScale = isLegacyFixed && isPortrait ? Math.max(0.56, width / 1280) : 1;

  const tx = -cam.x * depth;
  const ty = -cam.y * depth;
  const tz = cam.z * depth;
  const dofBlur =
    cam.aperture > 0
      ? Math.min(8, Math.abs(depth - cam.focusDepth) * cam.aperture * 8)
      : 0;
  // Subtle edge scale compensation when layer is DOF-blurred so edges never halo
  const blurComp = dofBlur > 0.25 ? 1 + dofBlur * 0.006 : 1;
  const scale = Math.max(0.1, (1 + (cam.zoom - 1) * depth) * portraitBaseScale * blurComp);

  const rotWeight = Math.min(1, Math.max(0, depth));
  const rot = cam.rotate * rotWeight;
  const rotX = cam.rotateX * rotWeight;
  const rotY = cam.rotateY * rotWeight;

  const transforms = [
    `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, ${tz.toFixed(2)}px)`,
    `scale(${scale.toFixed(4)})`,
    Math.abs(rot) > 0.005 ? `rotate(${rot.toFixed(3)}deg)` : "",
    Math.abs(rotX) > 0.005 ? `rotateX(${rotX.toFixed(3)}deg)` : "",
    Math.abs(rotY) > 0.005 ? `rotateY(${rotY.toFixed(3)}deg)` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      style={{
        position: "absolute",
        left: isLegacyFixed && isPortrait ? (width - 1920) / 2 : 0,
        top: isLegacyFixed && isPortrait ? (height - 1080) / 2 : 0,
        width: isLegacyFixed ? 1920 : width,
        height: isLegacyFixed ? 1080 : height,
        transformOrigin: "50% 50%",
        transform: transforms,
        filter: dofBlur > 0.25 ? `blur(${dofBlur.toFixed(2)}px)` : undefined,
        willChange: "transform",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/**
 * GPU-safe selective Depth-of-Field wrapper for discrete UI cards or icons.
 * Blurs ONLY this element's small bounding box (clamped <= 5.5px, dropped < 0.15px)
 * and gently attenuates opacity when out of the camera's `focusDepth`.
 */
export const FocalCard = ({
  depth = 1,
  maxBlurPx = 5.5,
  attenuateOpacity = true,
  style,
  children,
}: {
  depth?: number;
  maxBlurPx?: number;
  attenuateOpacity?: boolean;
  style?: CSSProperties;
  children: ReactNode;
}) => {
  const cam = useCamera();
  const dist = Math.abs(depth - cam.focusDepth);
  const blur = cam.aperture > 0 ? Math.min(maxBlurPx, dist * cam.aperture * 6.5) : 0;
  const opacity = attenuateOpacity && blur > 0.2 ? Math.max(0.55, 1 - blur * 0.065) : 1;

  return (
    <div
      style={{
        opacity,
        filter: blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

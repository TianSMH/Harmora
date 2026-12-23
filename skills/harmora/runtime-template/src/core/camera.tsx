import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, Easing, useCurrentFrame, useVideoConfig } from "remotion";
import {
  useColorWorld,
  withAlpha,
  type ColorWorld,
} from "./atelierPalettes";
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

  // Optional velocity-derived micro-banking (gives floating 2.5D/3D UI tactile spatial weight)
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

// ============================================================================
// CAMERA 3.0: SPATIAL STAGE 3D (TRUE PRESERVE-3D 4-PLANE DEPTH + HAZE + SHADOWS)
// ============================================================================

export const SPATIAL_PLANES = {
  farAtmosphere: -320,
  midSupport: -90,
  heroPlane: 0,
  foregroundBokeh: 160,
} as const;

export type SpatialPlaneName = keyof typeof SPATIAL_PLANES;

export interface SpatialStageContextValue {
  camera: CameraState;
  perspectivePx: number;
  keyLightAngleDeg: number;
  depthHazeColor: string;
  hazeStrength: number;
  width: number;
  height: number;
}

const SpatialStageContext = createContext<SpatialStageContextValue>({
  camera: DEFAULT_CAMERA,
  perspectivePx: 1400,
  keyLightAngleDeg: -32,
  depthHazeColor: "#131726",
  hazeStrength: 0.72,
  width: 1080,
  height: 1920,
});

export function useSpatialStage(): SpatialStageContextValue {
  return useContext(SpatialStageContext);
}

export interface KeylightShadowResult {
  boxShadow: string;
  offsetX: number;
  offsetY: number;
  blur: number;
  spread: number;
}

/**
 * Computes physically grounded keylight-coupled directional elevation shadows
 * that shift opposite `keyLightAngleDeg` and react subtly to camera orbit & 3D card tilt.
 */
export function computeKeylightShadow(opts: {
  keyLightAngleDeg?: number;
  elevation?: "flat" | "lifted" | "hero";
  elevationZ?: number;
  cameraRotateX?: number;
  cameraRotateY?: number;
  cardRotateX?: number;
  cardRotateY?: number;
  shadowBase?: string;
  focusAmount?: number;
}): KeylightShadowResult {
  const lightDeg = opts.keyLightAngleDeg ?? -32;
  const rad = (lightDeg * Math.PI) / 180;
  // Studio key from upper-left (-32deg) casts shadows down (+Y) and right (+X)
  const dirX = -Math.sin(rad);
  const dirY = Math.cos(rad);

  const elevMode = opts.elevation ?? "lifted";
  const zLift = Math.max(-40, Math.min(260, opts.elevationZ ?? 0));
  const f = Math.max(0, Math.min(1, opts.focusAmount ?? 0));
  const baseShadow = opts.shadowBase ?? "rgba(0, 0, 0, 0.42)";

  const tiltShiftX = ((opts.cardRotateY ?? 0) * 0.45 + (opts.cameraRotateY ?? 0) * 0.25);
  const tiltShiftY = (-(opts.cardRotateX ?? 0) * 0.45 + (opts.cameraRotateX ?? 0) * 0.25);

  const elevScale =
    (elevMode === "hero" ? 1.45 : elevMode === "flat" ? 0.45 : 1.0) *
    (1 + zLift * 0.0022 + f * 0.22);

  const dx1 = dirX * 4 * elevScale + tiltShiftX * 0.2;
  const dy1 = dirY * 6 * elevScale + tiltShiftY * 0.2;
  const dx2 = dirX * 14 * elevScale + tiltShiftX * 0.65;
  const dy2 = dirY * 22 * elevScale + tiltShiftY * 0.65;
  const dx3 = dirX * 26 * elevScale + tiltShiftX * 1.1;
  const dy3 = dirY * 42 * elevScale + tiltShiftY * 1.1;

  const blur = Math.round(48 * elevScale);
  const spread = Math.round(-12 * elevScale);

  const tiers =
    elevMode === "flat"
      ? [
          `${(dx1 * 0.4).toFixed(1)}px ${(dy1 * 0.4).toFixed(1)}px 3px ${withAlpha(baseShadow, 0.24)}`,
          `${dx1.toFixed(1)}px ${dy1.toFixed(1)}px ${Math.round(18 * elevScale)}px -4px ${withAlpha(baseShadow, 0.22 + f * 0.08)}`,
        ]
      : [
          `${(dx1 * 0.35).toFixed(1)}px ${(dy1 * 0.35).toFixed(1)}px 3px ${withAlpha(baseShadow, elevMode === "hero" ? 0.42 : 0.32)}`,
          `${dx2.toFixed(1)}px ${dy2.toFixed(1)}px ${Math.round(28 * elevScale)}px -6px ${withAlpha(baseShadow, (elevMode === "hero" ? 0.36 : 0.28) + f * 0.08)}`,
          `${dx3.toFixed(1)}px ${dy3.toFixed(1)}px ${blur}px ${spread}px ${withAlpha(baseShadow, (elevMode === "hero" ? 0.48 : 0.36) + f * 0.1)}`,
        ];

  return {
    boxShadow: tiers.join(", "),
    offsetX: dx2,
    offsetY: dy2,
    blur,
    spread,
  };
}

/**
 * Optical near-plane dissolve for `zTunnelFlythrough`:
 * smoothly fades a glass plane out as the camera physically glides *through* it
 * so zero near-clip popping or Z-inversion can ever occur.
 */
export function computeZTunnelOpacity(
  planeZ: number,
  cameraZ: number,
  perspectivePx = 1400
): number {
  const safeP = Math.max(200, perspectivePx);
  const relZ = planeZ + cameraZ;
  const fadeStart = safeP * 0.36;
  const fadeEnd = safeP * 0.72;
  if (relZ <= fadeStart) return 1;
  if (relZ >= fadeEnd) return 0;
  const u = (relZ - fadeStart) / Math.max(1, fadeEnd - fadeStart);
  return 1 - SILK_CURVES.velvetInOut(u);
}

export interface SpatialStage3DProps {
  keyframes: CameraKeyframe[];
  ambientDrift?: boolean | "gentle3d";
  /** Frame rate in which `keyframes[].frame` are authored (default `fps` for SpatialStage3D). */
  sourceFps?: number;
  impactFrames?: number[];
  shakeIntensity?: number;
  softPulseFrames?: number[];
  interpolation?: "segment" | "spline";
  splineTension?: number;
  bankStrength?: number;
  /** Coordinate space context (always defaults to native `"canvas"` for 3D portrait/landscape stages). */
  coordSpace?: CameraCoordSpace;
  /** CSS perspective distance in px (default 1400 — telephoto architectural glass look). */
  perspectivePx?: number;
  /** Override keylight angle in degrees (defaults to active `ColorWorld.keyLightAngleDeg`). */
  keyLightAngleDeg?: number;
  /** Override atmospheric depth haze color (defaults to active `ColorWorld.depthHazeColor`). */
  depthHazeColor?: string;
  /** 0..1 atmospheric depth haze intensity on distant negative-Z planes (default 0.72). */
  hazeStrength?: number;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * True `preserve-3d` 4-plane Spatial Cinematography Stage (Camera 3.0).
 * Houses `<SpatialPlane plane="farAtmosphere" | "midSupport" | "heroPlane" | "foregroundBokeh" />`
 * with authentic 3D perspective parallax, Z-tunnel flythroughs, atmospheric depth haze,
 * and keylight-coupled directional shadows.
 */
export const SpatialStage3D = ({
  keyframes,
  ambientDrift = "gentle3d",
  sourceFps,
  impactFrames,
  shakeIntensity = 0,
  softPulseFrames,
  interpolation = "spline",
  splineTension = 0.35,
  bankStrength = 0.18,
  coordSpace = "canvas",
  perspectivePx = 1400,
  keyLightAngleDeg,
  depthHazeColor,
  hazeStrength = 0.72,
  style,
  children,
}: SpatialStage3DProps) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const colorWorld = useColorWorld();
  const safeFps = Math.max(1, fps);
  const resolvedSourceFps = sourceFps ?? safeFps;
  const frameRatio = resolvedSourceFps / safeFps;
  const evalFrame = frame * frameRatio;

  const sorted = useMemo(
    () => [...keyframes].sort((a, b) => a.frame - b.frame),
    [keyframes]
  );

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

  const stageCtx = useMemo<SpatialStageContextValue>(
    () => ({
      camera: cam,
      perspectivePx,
      keyLightAngleDeg: keyLightAngleDeg ?? colorWorld.keyLightAngleDeg,
      depthHazeColor: depthHazeColor ?? colorWorld.depthHazeColor,
      hazeStrength: Math.max(0, Math.min(1, hazeStrength)),
      width,
      height,
    }),
    [
      cam,
      perspectivePx,
      keyLightAngleDeg,
      colorWorld.keyLightAngleDeg,
      depthHazeColor,
      colorWorld.depthHazeColor,
      hazeStrength,
      width,
      height,
    ]
  );

  const worldTransforms = [
    Math.abs(cam.z) > 0.01 ? `translate3d(0px, 0px, ${cam.z.toFixed(2)}px)` : "",
    Math.abs(cam.zoom - 1) > 0.0002 ? `scale(${cam.zoom.toFixed(4)})` : "",
    Math.abs(cam.rotate) > 0.005 ? `rotateZ(${cam.rotate.toFixed(3)}deg)` : "",
    Math.abs(cam.rotateX) > 0.005 ? `rotateX(${cam.rotateX.toFixed(3)}deg)` : "",
    Math.abs(cam.rotateY) > 0.005 ? `rotateY(${cam.rotateY.toFixed(3)}deg)` : "",
    Math.abs(cam.x) > 0.01 || Math.abs(cam.y) > 0.01
      ? `translate3d(${(-cam.x).toFixed(2)}px, ${(-cam.y).toFixed(2)}px, 0px)`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <CameraCoordContext.Provider value={coordSpace}>
      <CameraContext.Provider value={cam}>
        <SpatialStageContext.Provider value={stageCtx}>
          <AbsoluteFill
            style={{
              overflow: "hidden",
              perspective: `${Math.max(200, perspectivePx)}px`,
              perspectiveOrigin: "50% 50%",
              ...style,
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                width,
                height,
                transformStyle: "preserve-3d",
                transformOrigin: "50% 50%",
                transform: worldTransforms || undefined,
                willChange: "transform",
              }}
            >
              {children}
            </div>
          </AbsoluteFill>
        </SpatialStageContext.Provider>
      </CameraContext.Provider>
    </CameraCoordContext.Provider>
  );
};

export interface SpatialPlaneProps {
  /** Named depth plane (`farAtmosphere: -320`, `midSupport: -90`, `heroPlane: 0`, `foregroundBokeh: +160`). */
  plane?: SpatialPlaneName;
  /** Optional explicit Z offset in px (overrides `plane`). */
  z?: number;
  /** Optional static 3D plane tilt in degrees. */
  rotateX?: number;
  rotateY?: number;
  /** Apply Beer-Lambert atmospheric depth haze on negative-Z planes (default `true`). */
  depthHaze?: boolean | number;
  /** Automatically fade plane as camera flies *through* it during `zTunnelFlythrough` (default `true`). */
  nearClipFade?: boolean;
  /**
   * Optional subtle keylight-coupled directional shadow tint on foreground/mid planes
   * (zero `<feGaussianBlur>`, zero `backdropFilter`).
   */
  opacity?: number;
  pointerEvents?: CSSProperties["pointerEvents"];
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * True `preserve-3d` depth plane positioned at `translateZ(z)` inside `<SpatialStage3D>`.
 * Automatically applies atmospheric depth haze on recessed planes (`z < 0`) and
 * glitch-free near-plane dissolve during `zTunnelFlythrough` camera passes.
 */
export const SpatialPlane = ({
  plane = "heroPlane",
  z,
  rotateX = 0,
  rotateY = 0,
  depthHaze = true,
  nearClipFade = true,
  opacity = 1,
  pointerEvents,
  style,
  children,
}: SpatialPlaneProps) => {
  const stage = useSpatialStage();
  const resolvedZ = z ?? SPATIAL_PLANES[plane];

  const tunnelFade = nearClipFade
    ? computeZTunnelOpacity(resolvedZ, stage.camera.z, stage.perspectivePx)
    : 1;
  if (tunnelFade <= 0.004 || opacity <= 0.004) return null;

  // Effective distance behind the focal plane (0 when brought into hero plane via Z-tunnel)
  const effectiveZ = resolvedZ + stage.camera.z;
  const distBehind = Math.max(0, -effectiveZ);
  const hazeMultiplier =
    typeof depthHaze === "number" ? depthHaze : depthHaze ? stage.hazeStrength : 0;
  const hazeRatio =
    hazeMultiplier > 0 && distBehind > 12
      ? Math.min(0.46, (1 - Math.exp(-distBehind / 520)) * hazeMultiplier)
      : 0;

  const finalOpacity = Math.max(0, Math.min(1, opacity * tunnelFade * (1 - hazeRatio * 0.36)));

  const transforms = [
    `translate3d(0px, 0px, ${resolvedZ.toFixed(2)}px)`,
    Math.abs(rotateX) > 0.005 ? `rotateX(${rotateX.toFixed(3)}deg)` : "",
    Math.abs(rotateY) > 0.005 ? `rotateY(${rotateY.toFixed(3)}deg)` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        width: stage.width,
        height: stage.height,
        transformStyle: "preserve-3d",
        transformOrigin: "50% 50%",
        transform: transforms,
        opacity: finalOpacity,
        pointerEvents,
        ...style,
      }}
    >
      {children}
      {/* Pure-GPU atmospheric depth haze tint veil for recessed negative-Z planes (feathered to transparent at edges so 3D plane bounds never show a rectangle!) */}
      {hazeRatio > 0.015 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            background: `radial-gradient(ellipse 68% 64% at 50% 48%, ${withAlpha(stage.depthHazeColor, hazeRatio * 0.36)} 0%, ${withAlpha(stage.depthHazeColor, hazeRatio * 0.14)} 62%, rgba(0, 0, 0, 0) 100%)`,
          }}
        />
      ) : null}
    </div>
  );
};

// ============================================================================
// SHOT GRAMMAR LIBRARY (APPLE-KEYNOTE & DISNEY 3D CAMERA MOVES)
// ============================================================================

export interface MacroSkimOptions {
  startFrame: number;
  endFrame: number;
  /** Target point `(x, y)` relative to canvas center (0, 0). */
  focusX?: number;
  focusY?: number;
  /** Lateral skim travel in px across the macro detail (default 140). */
  skimDx?: number;
  skimDy?: number;
  /** Macro zoom clamped to cinema sweet spot `1.8x..2.6x` (default 2.15). */
  zoom?: number;
  endZoom?: number;
  /** Shallow oblique skim pitch in degrees (default 14). */
  rotateX?: number;
  /** Oblique skim yaw sweep in degrees (default [-10, +8]). */
  rotateYRange?: [number, number];
  easing?: CameraEasing;
}

/**
 * Shot Grammar #1 — `macroSkim`:
 * `zoom 1.8x–2.6x`, shallow oblique skim gliding closely across a hero glass edge,
 * blinking cursor, or anodized hardware detail.
 */
export function macroSkim(opts: MacroSkimOptions): CameraKeyframe[] {
  const z0 = Math.max(1.8, Math.min(2.6, opts.zoom ?? 2.15));
  const z1 = Math.max(1.8, Math.min(2.6, opts.endZoom ?? Math.min(2.6, z0 + 0.14)));
  const fx = opts.focusX ?? 0;
  const fy = opts.focusY ?? 0;
  const dx = opts.skimDx ?? 140;
  const dy = opts.skimDy ?? -24;
  const rotX = opts.rotateX ?? 14;
  const [ry0, ry1] = opts.rotateYRange ?? [-10, 8];

  return [
    {
      frame: opts.startFrame,
      x: fx - dx * 0.5,
      y: fy - dy * 0.5,
      z: 0,
      zoom: z0,
      rotate: -0.6,
      rotateX: rotX,
      rotateY: ry0,
      easing: opts.easing ?? "liquidGlide",
    },
    {
      frame: opts.endFrame,
      x: fx + dx * 0.5,
      y: fy + dy * 0.5,
      z: 0,
      zoom: z1,
      rotate: 0.4,
      rotateX: rotX - 2,
      rotateY: ry1,
      easing: opts.easing ?? "liquidGlide",
    },
  ];
}

export interface IsometricHeroOptions {
  startFrame: number;
  endFrame: number;
  focusX?: number;
  focusY?: number;
  /** Architectural pitch clamped to `12°..24°` (default 17°). */
  rotateX?: number;
  /** Hero 3/4 yaw sweep inside `-18°..+18°` (default [-14°, +10°]). */
  rotateYRange?: [number, number];
  zoom?: number;
  endZoom?: number;
  z?: number;
  easing?: CameraEasing;
}

/**
 * Shot Grammar #2 — `isometricHero`:
 * Sculptural 3/4 architectural hero pose (`rotateX 12°–24°`, `rotateY -18°..+18°`)
 * orbiting slowly to showcase multi-plane 3D separation & reactive specular bevels.
 */
export function isometricHero(opts: IsometricHeroOptions): CameraKeyframe[] {
  const rx = Math.max(12, Math.min(24, opts.rotateX ?? 17));
  const clampYaw = (v: number) => Math.max(-18, Math.min(18, v));
  const [ry0, ry1] = opts.rotateYRange ?? [-14, 10];
  const z0 = opts.zoom ?? 1.12;
  const z1 = opts.endZoom ?? 1.18;

  return [
    {
      frame: opts.startFrame,
      x: opts.focusX ?? 0,
      y: opts.focusY ?? 0,
      z: opts.z ?? 0,
      zoom: z0,
      rotate: -0.5,
      rotateX: rx,
      rotateY: clampYaw(ry0),
      easing: opts.easing ?? "velvetInOut",
    },
    {
      frame: opts.endFrame,
      x: opts.focusX ?? 0,
      y: (opts.focusY ?? 0) - 10,
      z: opts.z ?? 0,
      zoom: z1,
      rotate: 0.35,
      rotateX: Math.max(12, Math.min(24, rx - 2.5)),
      rotateY: clampYaw(ry1),
      easing: opts.easing ?? "velvetInOut",
    },
  ];
}

export interface OffAxisThirdsOptions {
  startFrame: number;
  endFrame?: number;
  viewport?: { width: number; height: number };
  /** Places subject on left or right rule-of-thirds vertical axis. */
  side?: "left" | "right";
  /** Places subject on upper, center, or lower rule-of-thirds band. */
  vertical?: "upper" | "center" | "lower";
  zoom?: number;
  rotateX?: number;
  counterYawDeg?: number;
  easing?: CameraEasing;
}

/**
 * Shot Grammar #3 — `offAxisRuleOfThirds`:
 * Composes the hero off-center along a rule-of-thirds editorial axis with subtle
 * counter-yaw so negative space breathes with luxury product photography poise.
 */
export function offAxisRuleOfThirds(opts: OffAxisThirdsOptions): CameraKeyframe[] {
  const vw = opts.viewport?.width ?? 1080;
  const vh = opts.viewport?.height ?? 1920;
  const sideSign = (opts.side ?? "left") === "left" ? -1 : 1;
  const vertSign =
    opts.vertical === "upper" ? -1 : opts.vertical === "lower" ? 1 : 0;

  // Shifting camera opposite the desired subject screen-side places the subject on the third
  const x = -sideSign * vw * 0.14;
  const y = -vertSign * vh * 0.08;
  const yaw = sideSign * (opts.counterYawDeg ?? 10.5);
  const rx = opts.rotateX ?? 8.5;
  const zoom = opts.zoom ?? 1.24;

  const first: CameraKeyframe = {
    frame: opts.startFrame,
    x,
    y,
    z: 0,
    zoom,
    rotate: sideSign * -0.5,
    rotateX: rx,
    rotateY: yaw,
    easing: opts.easing ?? "velvetInOut",
  };
  if (opts.endFrame === undefined || opts.endFrame <= opts.startFrame) {
    return [first];
  }
  return [
    first,
    {
      frame: opts.endFrame,
      x: x + sideSign * 26,
      y: y - 14,
      z: 0,
      zoom: zoom + 0.06,
      rotate: sideSign * -0.2,
      rotateX: rx - 1.5,
      rotateY: yaw * 0.72,
      easing: opts.easing ?? "liquidGlide",
    },
  ];
}

export interface ZTunnelFlythroughOptions {
  startFrame: number;
  endFrame: number;
  /** Starting camera Z (default 0 = heroPlane). */
  fromZ?: number;
  /** Target camera Z — e.g. `+420` flies *through* `z: 0` right into a next beat at `z: -420`! */
  toZ?: number;
  fromX?: number;
  fromY?: number;
  toX?: number;
  toY?: number;
  zoom?: number;
  /** Subtle optical barrel roll peak during Z-dive (default -2.4deg, settles back to 0). */
  barrelRollDeg?: number;
  easing?: CameraEasing;
}

/**
 * Shot Grammar #4 — `zTunnelFlythrough`:
 * Physically glides the camera along `+Z` *through* one glass frame directly into
 * the next spatial beat on a deeper plane — zero fade cuts!
 */
export function zTunnelFlythrough(opts: ZTunnelFlythroughOptions): CameraKeyframe[] {
  const fromZ = opts.fromZ ?? 0;
  const toZ = opts.toZ ?? 420;
  const midFrame = Math.round((opts.startFrame + opts.endFrame) * 0.5);
  const fx = opts.fromX ?? 0;
  const fy = opts.fromY ?? 0;
  const tx = opts.toX ?? 0;
  const ty = opts.toY ?? 0;
  const zoom = opts.zoom ?? 1.04;
  const roll = opts.barrelRollDeg ?? -2.4;

  return [
    {
      frame: opts.startFrame,
      x: fx,
      y: fy,
      z: fromZ,
      zoom,
      rotate: 0,
      rotateX: 10,
      rotateY: -6,
      easing: opts.easing ?? "velvetInOut",
    },
    {
      frame: midFrame,
      x: (fx + tx) * 0.5,
      y: (fy + ty) * 0.5,
      z: fromZ + (toZ - fromZ) * 0.54,
      zoom: zoom + 0.08,
      rotate: roll,
      rotateX: 4,
      rotateY: 0,
      easing: opts.easing ?? "velvetInOut",
    },
    {
      frame: opts.endFrame,
      x: tx,
      y: ty,
      z: toZ,
      zoom: 1.0,
      rotate: 0,
      rotateX: 6,
      rotateY: 4,
      easing: "silkOut",
    },
  ];
}

export interface WideEditorialPullbackOptions {
  startFrame: number;
  endFrame: number;
  startX?: number;
  startY?: number;
  endX?: number;
  endY?: number;
  startZoom?: number;
  endZoom?: number;
  startZ?: number;
  endZ?: number;
  startRotateX?: number;
  endRotateX?: number;
  startRotateY?: number;
  endRotateY?: number;
  easing?: CameraEasing;
}

/**
 * Shot Grammar #5 — `wideEditorialPullback`:
 * Grand luxury pullback revealing the full constellation of parallel cards or
 * converging into a centered hero monolith resolve.
 */
export function wideEditorialPullback(opts: WideEditorialPullbackOptions): CameraKeyframe[] {
  return [
    {
      frame: opts.startFrame,
      x: opts.startX ?? 0,
      y: opts.startY ?? 0,
      z: opts.startZ ?? 0,
      zoom: opts.startZoom ?? 1.52,
      rotate: -0.6,
      rotateX: opts.startRotateX ?? 14,
      rotateY: opts.startRotateY ?? -9,
      easing: opts.easing ?? "cinematicPull",
    },
    {
      frame: opts.endFrame,
      x: opts.endX ?? 0,
      y: opts.endY ?? 0,
      z: opts.endZ ?? 0,
      zoom: opts.endZoom ?? 0.94,
      rotate: 0,
      rotateX: opts.endRotateX ?? 5,
      rotateY: opts.endRotateY ?? 0,
      easing: opts.easing ?? "cinematicPull",
    },
  ];
}

/**
 * Merges and deduplicates multiple Shot Grammar clips into a single clean,
 * monotonically sorted `CameraKeyframe[]` ready for `<SpatialStage3D>` or `<CameraRig>`.
 */
export function composeShotSequence(shots: CameraKeyframe[][]): CameraKeyframe[] {
  const byFrame = new Map<number, CameraKeyframe>();
  for (const clip of shots) {
    for (const kf of clip) {
      byFrame.set(Math.round(kf.frame), { ...kf, frame: Math.round(kf.frame) });
    }
  }
  return Array.from(byFrame.values()).sort((a, b) => a.frame - b.frame);
}

export const SHOT_GRAMMAR = {
  macroSkim,
  isometricHero,
  offAxisRuleOfThirds,
  zTunnelFlythrough,
  wideEditorialPullback,
  composeShotSequence,
} as const;

// ============================================================================
// HYBRID 3D BRIDGE (THREE.JS LookDev3D MONOLITH <-> 2D CRISP GLASS OVERLAYS)
// ============================================================================

export type Vec3Tuple = [number, number, number];

export interface HybridCameraPose {
  position: Vec3Tuple;
  target: Vec3Tuple;
  up: Vec3Tuple;
  fovDeg: number;
  aspect: number;
  near: number;
  far: number;
  pixelsPerUnit: number;
}

export interface ThreePerspectiveCameraLike {
  position: { set: (x: number, y: number, z: number) => unknown };
  up: { set: (x: number, y: number, z: number) => unknown };
  fov: number;
  aspect: number;
  near: number;
  far: number;
  lookAt: (x: number, y: number, z: number) => unknown;
  updateProjectionMatrix: () => unknown;
}

export interface ProjectedOverlay2D {
  /** Screen X coordinate in canvas px. */
  x: number;
  /** Screen Y coordinate in canvas px. */
  y: number;
  /** Perspective scale factor matching 1.0 at the hero focal plane (`z = 0`). */
  scale: number;
  /** View-space distance from camera along forward axis (in world units). */
  depth: number;
  /** Normalized device coordinates `[-1..1]`. */
  ndcX: number;
  ndcY: number;
  /** True when strictly in front of camera near plane. */
  visible: boolean;
  /** Ready-to-spread positioning CSS for a crisp 2D glass overlay pinned to this 3D point. */
  style: CSSProperties;
}

/**
 * Exact vertical FOV (degrees) for a Three.js `PerspectiveCamera` so its projection
 * matches CSS `perspective: ${perspectivePx}px` at viewport height `heightPx` pixel-for-pixel!
 */
export function computeThreeFovForPerspective(
  heightPx: number,
  perspectivePx = 1400
): number {
  const safeH = Math.max(1, heightPx);
  const safeP = Math.max(100, perspectivePx);
  return (2 * Math.atan(safeH / (2 * safeP)) * 180) / Math.PI;
}

function normalize3(v: Vec3Tuple): Vec3Tuple {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}

function cross3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a: Vec3Tuple, b: Vec3Tuple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Converts a Harmora `CameraState` (from `<SpatialStage3D>` / `evaluateCamera`)
 * into a mathematically identical Three.js `PerspectiveCamera` pose so 3D PBR
 * `LookDev3D` hero monoliths and 2D `<SpecularGlassCard>` overlays share ONE unified lens!
 */
export function cameraStateToThreePose(
  cam: CameraState,
  viewport: { width: number; height: number },
  opts: {
    perspectivePx?: number;
    pixelsPerUnit?: number;
    near?: number;
    far?: number;
  } = {}
): HybridCameraPose {
  const perspectivePx = Math.max(200, opts.perspectivePx ?? 1400);
  const ppu = Math.max(1, opts.pixelsPerUnit ?? 100);
  const fovDeg = computeThreeFovForPerspective(viewport.height, perspectivePx);
  const aspect = Math.max(0.1, viewport.width / Math.max(1, viewport.height));

  // Target pivot in Three.js world space (Y-up matches flipped CSS Y-down)
  const target: Vec3Tuple = [cam.x / ppu, -cam.y / ppu, -cam.z / ppu];
  const dist = perspectivePx / Math.max(0.15, cam.zoom) / ppu;

  // Orbit eye offset around target matching CSS rotateX / rotateY / rotateZ
  const rx = (cam.rotateX * Math.PI) / 180;
  const ry = (-cam.rotateY * Math.PI) / 180;
  const rz = (-cam.rotate * Math.PI) / 180;

  const ex = Math.sin(ry) * Math.cos(rx) * dist;
  const ey = Math.sin(rx) * dist;
  const ez = Math.cos(ry) * Math.cos(rx) * dist;

  const position: Vec3Tuple = [target[0] + ex, target[1] + ey, target[2] + ez];

  // Apply camera roll around forward view vector
  const rawUp: Vec3Tuple = [-Math.sin(rz), Math.cos(rz), 0];

  return {
    position,
    target,
    up: normalize3(rawUp),
    fovDeg,
    aspect,
    near: opts.near ?? 0.1,
    far: opts.far ?? 200,
    pixelsPerUnit: ppu,
  };
}

/**
 * Applies a `HybridCameraPose` directly onto a Three.js `PerspectiveCamera`
 * (zero runtime Three.js import required in 2D modules).
 */
export function syncThreeCameraFromStage(
  camera: ThreePerspectiveCameraLike,
  pose: HybridCameraPose
): void {
  camera.fov = pose.fovDeg;
  camera.aspect = pose.aspect;
  camera.near = pose.near;
  camera.far = pose.far;
  camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
  camera.up.set(pose.up[0], pose.up[1], pose.up[2]);
  camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
  camera.updateProjectionMatrix();
}

/**
 * Projects any 3D world point `[x, y, z]` (e.g., an edge anchor on a `LookDev3D`
 * anodized-aluminum monolith) onto exact 2D canvas pixel coordinates `(x, y)` + perspective scale
 * so crisp 2D glass overlays stay pixel-locked as the camera orbits or zooms!
 */
export function projectWorld3DToViewport(
  worldPos: Vec3Tuple,
  pose: HybridCameraPose,
  viewport: { width: number; height: number }
): ProjectedOverlay2D {
  const fwd = normalize3([
    pose.target[0] - pose.position[0],
    pose.target[1] - pose.position[1],
    pose.target[2] - pose.position[2],
  ]);
  const right = normalize3(cross3(fwd, pose.up));
  const trueUp = cross3(right, fwd);

  const rel: Vec3Tuple = [
    worldPos[0] - pose.position[0],
    worldPos[1] - pose.position[1],
    worldPos[2] - pose.position[2],
  ];

  const viewX = dot3(rel, right);
  const viewY = dot3(rel, trueUp);
  const viewZ = dot3(rel, fwd); // positive in front of camera

  const visible = viewZ > pose.near && viewZ < pose.far;
  const safeDepth = Math.max(pose.near, viewZ);
  const tanHalfFov = Math.tan(((pose.fovDeg * Math.PI) / 180) * 0.5);
  const halfHeightAtZ = safeDepth * tanHalfFov;
  const halfWidthAtZ = halfHeightAtZ * pose.aspect;

  const ndcX = viewX / Math.max(1e-5, halfWidthAtZ);
  const ndcY = viewY / Math.max(1e-5, halfHeightAtZ);

  const x = (ndcX * 0.5 + 0.5) * viewport.width;
  const y = (0.5 - ndcY * 0.5) * viewport.height;

  // Reference distance to target plane so scale = 1.0 at target focal depth
  const refDist = Math.hypot(
    pose.target[0] - pose.position[0],
    pose.target[1] - pose.position[1],
    pose.target[2] - pose.position[2]
  );
  const scale = Math.max(0.05, Math.min(4.0, refDist / safeDepth));

  return {
    x,
    y,
    scale,
    depth: viewZ,
    ndcX,
    ndcY,
    visible,
    style: {
      position: "absolute",
      left: 0,
      top: 0,
      opacity: visible ? 1 : 0,
      transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(4)})`,
      transformOrigin: "50% 50%",
      pointerEvents: "none",
    },
  };
}

export interface AnodizedMonolithSpec {
  /** Brushed anodized aluminum/titanium body color (hex number for Three.js `pbrMat`). */
  chassisHex: number;
  chassisRoughness: number;
  chassisMetalness: number;
  /** Front smoked/crystal glass slab tint. */
  glassHex: number;
  glassRoughness: number;
  /** Chamfer rim highlight & accent emission tint. */
  accentHex: number;
  /** Three.js studio lighting rig matched to the active `ColorWorld`. */
  keyLightDir: Vec3Tuple;
  keyLightHex: number;
  keyLightIntensity: number;
  fillLightHex: number;
  fillLightIntensity: number;
  rimLightHex: number;
  rimLightIntensity: number;
}

function cssHexToNumber(hex: string, fallback = 0x161a26): number {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 6) {
    const n = parseInt(clean, 16);
    if (!Number.isNaN(n)) return n;
  }
  return fallback;
}

/**
 * Generates physically matched Three.js `LookDev3D` anodized-aluminum & glass hero monolith
 * material + 3-point studio lighting parameters synchronized to a Harmora `ColorWorld`.
 */
export function buildAnodizedMonolithSpec(world: ColorWorld): AnodizedMonolithSpec {
  const est = world.states.establish;
  const lightRad = (est.keyLightAngleDeg * Math.PI) / 180;
  const keyLightDir = normalize3([Math.sin(lightRad) * 0.85, 0.72, 0.65]);
  const isDarkWorld = world.appearance === "dark";

  return {
    chassisHex: isDarkWorld ? 0x1e2230 : 0x262934,
    chassisRoughness: 0.28,
    chassisMetalness: 0.88,
    glassHex: isDarkWorld ? 0x111522 : 0x151826,
    glassRoughness: 0.12,
    accentHex: cssHexToNumber(world.hardwareSurface.accent, 0xe8c99b),
    keyLightDir,
    keyLightHex: cssHexToNumber(world.volumetricRayColor, 0xfff4e0),
    keyLightIntensity: isDarkWorld ? 2.4 : 2.1,
    fillLightHex: cssHexToNumber(est.palette.ambientFill, 0x8898f0),
    fillLightIntensity: isDarkWorld ? 0.95 : 1.15,
    rimLightHex: cssHexToNumber(world.causticAccentColor, 0x8c9bff),
    rimLightIntensity: 1.45,
  };
}

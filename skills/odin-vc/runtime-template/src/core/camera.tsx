import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, Easing, useCurrentFrame, useVideoConfig } from "remotion";

export type CameraEasing =
  | "smooth"
  | "whip"
  | "linear"
  | "expoOut"
  | "expoInOut"
  | "whipSnap"
  | "cinematicPull";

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

export function evaluateCamera(
  frame: number,
  keyframes: CameraKeyframe[],
  ambientDrift = true,
  impactFrames?: number[],
  shakeIntensity = 0
): CameraState {
  let base: CameraState = { ...DEFAULT_CAMERA };

  if (keyframes.length === 1) {
    base = keyframeToState(keyframes[0]);
  } else if (keyframes.length > 1) {
    if (frame <= keyframes[0].frame) {
      base = keyframeToState(keyframes[0]);
    } else if (frame >= keyframes[keyframes.length - 1].frame) {
      base = keyframeToState(keyframes[keyframes.length - 1]);
    } else {
      for (let i = 0; i < keyframes.length - 1; i++) {
        const a = keyframes[i];
        const b = keyframes[i + 1];
        if (frame >= a.frame && frame <= b.frame) {
          const span = Math.max(1, b.frame - a.frame);
          const rawT = (frame - a.frame) / span;
          const e = applyEase(rawT, b.easing ?? "smooth");
          const sa = keyframeToState(a);
          const sb = keyframeToState(b);
          base = {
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
          break;
        }
      }
    }
  }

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

  if (!ambientDrift) {
    return {
      ...base,
      x: base.x + shakeX,
      y: base.y + shakeY,
      rotate: base.rotate + shakeRot,
    };
  }

  return {
    ...base,
    x: base.x + Math.sin(frame * 0.032) * 5 + shakeX,
    y: base.y + Math.cos(frame * 0.024) * 3.5 + shakeY,
    zoom: base.zoom + Math.sin(frame * 0.021) * 0.006,
    rotate: base.rotate + Math.sin(frame * 0.017) * 0.14 + shakeRot,
  };
}

export const CameraRig = ({
  keyframes,
  ambientDrift = true,
  sourceFps = 30,
  impactFrames,
  shakeIntensity = 0,
  perspectivePx = 1200,
  children,
}: {
  keyframes: CameraKeyframe[];
  ambientDrift?: boolean;
  sourceFps?: number;
  impactFrames?: number[];
  shakeIntensity?: number;
  perspectivePx?: number;
  children: ReactNode;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const frameRatio = sourceFps / Math.max(1, fps);
  const evalFrame = frame * frameRatio;

  const sorted = useMemo(
    () => [...keyframes].sort((a, b) => a.frame - b.frame),
    [keyframes]
  );
  const cam = evaluateCamera(evalFrame, sorted, ambientDrift, impactFrames, shakeIntensity);

  return (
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
  );
};

export const ParallaxLayer = ({
  depth = 1,
  style,
  children,
}: {
  depth?: number;
  style?: CSSProperties;
  children: ReactNode;
}) => {
  const cam = useCamera();
  const { width, height } = useVideoConfig();
  const isPortrait = height > width;
  const portraitBaseScale = isPortrait ? Math.max(0.56, width / 1280) : 1;

  const tx = -cam.x * depth;
  const ty = -cam.y * depth;
  const tz = cam.z * depth;
  const scale = Math.max(0.1, (1 + (cam.zoom - 1) * depth) * portraitBaseScale);
  const rotWeight = Math.min(1, Math.max(0, depth));
  const rot = cam.rotate * rotWeight;
  const rotX = cam.rotateX * rotWeight;
  const rotY = cam.rotateY * rotWeight;
  const dofBlur =
    cam.aperture > 0 ? Math.abs(depth - cam.focusDepth) * cam.aperture * 10 : 0;

  const transforms = [
    `translate3d(${tx}px, ${ty}px, ${tz}px)`,
    `scale(${scale})`,
    rot !== 0 ? `rotate(${rot}deg)` : "",
    rotX !== 0 ? `rotateX(${rotX}deg)` : "",
    rotY !== 0 ? `rotateY(${rotY}deg)` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      style={{
        position: "absolute",
        left: isPortrait ? (width - 1920) / 2 : 0,
        top: isPortrait ? (height - 1080) / 2 : 0,
        width: 1920,
        height: 1080,
        transformOrigin: "50% 50%",
        transform: transforms,
        filter: dofBlur > 0.25 ? `blur(${Math.min(18, dofBlur).toFixed(2)}px)` : undefined,
        willChange: "transform",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

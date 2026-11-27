import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";

export interface CameraKeyframe {
  frame: number;
  x: number;
  y: number;
  zoom: number;
  rotate?: number;
  easing?: "smooth" | "whip" | "linear";
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  rotate: number;
}

const DEFAULT_CAMERA: CameraState = { x: 0, y: 0, zoom: 1, rotate: 0 };

const CameraContext = createContext<CameraState>(DEFAULT_CAMERA);

export function useCamera(): CameraState {
  return useContext(CameraContext);
}

function applyEase(t: number, mode: "smooth" | "whip" | "linear" = "smooth"): number {
  const c = Math.max(0, Math.min(1, t));
  if (mode === "linear") return c;
  if (mode === "whip") {
    return c < 0.5
      ? 0.5 * Math.pow(2 * c, 3.2)
      : 1 - 0.5 * Math.pow(2 * (1 - c), 3.2);
  }
  return c * c * (3 - 2 * c);
}

export function evaluateCamera(
  frame: number,
  keyframes: CameraKeyframe[],
  ambientDrift = true
): CameraState {
  let base: CameraState = { ...DEFAULT_CAMERA };

  if (keyframes.length === 1) {
    const k = keyframes[0];
    base = { x: k.x, y: k.y, zoom: k.zoom, rotate: k.rotate ?? 0 };
  } else if (keyframes.length > 1) {
    if (frame <= keyframes[0].frame) {
      const k = keyframes[0];
      base = { x: k.x, y: k.y, zoom: k.zoom, rotate: k.rotate ?? 0 };
    } else if (frame >= keyframes[keyframes.length - 1].frame) {
      const k = keyframes[keyframes.length - 1];
      base = { x: k.x, y: k.y, zoom: k.zoom, rotate: k.rotate ?? 0 };
    } else {
      for (let i = 0; i < keyframes.length - 1; i++) {
        const a = keyframes[i];
        const b = keyframes[i + 1];
        if (frame >= a.frame && frame <= b.frame) {
          const span = Math.max(1, b.frame - a.frame);
          const rawT = (frame - a.frame) / span;
          const e = applyEase(rawT, b.easing ?? "smooth");
          base = {
            x: a.x + (b.x - a.x) * e,
            y: a.y + (b.y - a.y) * e,
            zoom: a.zoom + (b.zoom - a.zoom) * e,
            rotate: (a.rotate ?? 0) + ((b.rotate ?? 0) - (a.rotate ?? 0)) * e,
          };
          break;
        }
      }
    }
  }

  if (!ambientDrift) return base;

  return {
    x: base.x + Math.sin(frame * 0.032) * 5,
    y: base.y + Math.cos(frame * 0.024) * 3.5,
    zoom: base.zoom + Math.sin(frame * 0.021) * 0.006,
    rotate: base.rotate + Math.sin(frame * 0.017) * 0.14,
  };
}

export const CameraRig = ({
  keyframes,
  ambientDrift = true,
  sourceFps = 30,
  children,
}: {
  keyframes: CameraKeyframe[];
  ambientDrift?: boolean;
  sourceFps?: number;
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
  const cam = evaluateCamera(evalFrame, sorted, ambientDrift);

  return (
    <CameraContext.Provider value={cam}>
      <AbsoluteFill style={{ overflow: "hidden" }}>{children}</AbsoluteFill>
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
  const scale = Math.max(0.1, (1 + (cam.zoom - 1) * depth) * portraitBaseScale);
  const rot = cam.rotate * Math.min(1, Math.max(0, depth));

  return (
    <div
      style={{
        position: "absolute",
        left: isPortrait ? (width - 1920) / 2 : 0,
        top: isPortrait ? (height - 1080) / 2 : 0,
        width: 1920,
        height: 1080,
        transformOrigin: "50% 50%",
        transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale}) rotate(${rot}deg)`,
        willChange: "transform",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

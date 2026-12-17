import type { ReactNode } from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_DISPLAY } from "./fonts";

export const VelocityBlur = ({
  active,
  intensity = 1,
  direction = "x",
  children,
}: {
  active: boolean;
  intensity?: number;
  direction?: "x" | "y" | "zoom";
  children: ReactNode;
}) => {
  if (!active || intensity <= 0.02) {
    return <>{children}</>;
  }

  const clamped = Math.max(0, Math.min(1, intensity));
  const stretchX = direction === "x" ? 1 + clamped * 0.08 : direction === "zoom" ? 1 + clamped * 0.04 : 1;
  const stretchY = direction === "y" ? 1 + clamped * 0.08 : direction === "zoom" ? 1 + clamped * 0.04 : 1;
  const blurPx = clamped * 2.4;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `scale(${stretchX}, ${stretchY})`,
        filter: blurPx > 0.3 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
      }}
    >
      {children}
    </div>
  );
};

export const DiegeticCallout = ({
  text,
  frame,
  triggerFrame,
  durationFrames = 42,
  color = "#FFD166",
  x = 960,
  y = 220,
  fontSize = 86,
  rotate = -3,
}: {
  text: string;
  frame: number;
  triggerFrame: number;
  durationFrames?: number;
  color?: string;
  x?: number;
  y?: number;
  fontSize?: number;
  rotate?: number;
}) => {
  const { fps } = useVideoConfig();
  const local = frame - triggerFrame;
  if (local < 0 || local > durationFrames) return null;

  const pop = spring({
    frame: local,
    fps,
    config: { damping: 12, stiffness: 260, mass: 0.6 },
  });
  const fadeOut =
    local > durationFrames - 10
      ? Math.max(0, (durationFrames - local) / 10)
      : 1;
  const driftY = local * -0.45;

  return (
    <g
      transform={`translate(${x}, ${y + driftY}) rotate(${rotate}) scale(${0.75 + pop * 0.25})`}
      opacity={Math.min(1, pop * 2) * fadeOut}
      style={{ pointerEvents: "none" }}
    >
      <text
        x="0"
        y="0"
        textAnchor="middle"
        fill={color}
        fontFamily={FONT_DISPLAY}
        fontSize={fontSize}
        fontWeight="800"
        letterSpacing="-2"
        opacity="0.22"
        transform="translate(0, 8)"
      >
        {text}
      </text>
      <text
        x="0"
        y="0"
        textAnchor="middle"
        fill={color}
        fontFamily={FONT_DISPLAY}
        fontSize={fontSize}
        fontWeight="800"
        letterSpacing="-2"
      >
        {text}
      </text>
    </g>
  );
};

function buildAnimatedGrainUri(size = 128, specks = 220): string {
  const rects: string[] = [];
  for (let i = 0; i < specks; i++) {
    const s1 = Math.sin(i * 19.31 + 3.17) * 43758.5453;
    const s2 = Math.sin(i * 47.73 + 8.91) * 43758.5453;
    const s3 = Math.sin(i * 91.11 + 1.43) * 43758.5453;
    const x = Math.floor((s1 - Math.floor(s1)) * size);
    const y = Math.floor((s2 - Math.floor(s2)) * size);
    const f3 = s3 - Math.floor(s3);
    const w = f3 > 0.72 ? 2 : 1;
    const h = f3 < 0.28 ? 2 : 1;
    const fill = i % 2 === 0 ? "#ffffff" : "#000000";
    const alpha = (0.2 + f3 * 0.42).toFixed(2);
    rects.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${alpha}"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${rects.join("")}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const SUBTLE_GRAIN_TILE_URI = buildAnimatedGrainUri(128, 220);

/**
 * Deterministic living 12fps monochrome film grain (GPU-tiled single cached texture,
 * zero static dirty-lens artifact and zero per-frame SVG filter cost).
 */
export const SubtleGrain = ({
  opacity = 0.035,
  stepFps = 12,
}: {
  opacity?: number;
  stepFps?: number;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (opacity <= 0.001) return null;

  const stepIdx = stepFps > 0 ? Math.floor((frame / Math.max(1, fps)) * stepFps) : 0;
  const offX = (stepIdx * 79) % 128;
  const offY = (stepIdx * 47) % 128;
  const flipX = stepIdx % 2 === 0 ? 1 : -1;
  const flipY = (stepIdx >> 1) % 2 === 0 ? 1 : -1;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        opacity,
        zIndex: 14,
        mixBlendMode: "soft-light",
        backgroundImage: SUBTLE_GRAIN_TILE_URI,
        backgroundRepeat: "repeat",
        backgroundSize: "128px 128px",
        backgroundPosition: `${offX}px ${offY}px`,
        transform: `scale(${flipX}, ${flipY})`,
      }}
    />
  );
};

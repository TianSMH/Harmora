import type { ReactNode } from "react";
import { spring, useVideoConfig } from "remotion";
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

const GRAIN_DOTS = Array.from({ length: 72 }, (_, i) => {
  const s1 = Math.sin(i * 19.31 + 3.17) * 43758.5453;
  const s2 = Math.sin(i * 47.73 + 8.91) * 43758.5453;
  const s3 = Math.sin(i * 91.11 + 1.43) * 43758.5453;
  return {
    x: (s1 - Math.floor(s1)) * 120,
    y: (s2 - Math.floor(s2)) * 120,
    r: 0.6 + (s3 - Math.floor(s3)) * 0.9,
    a: 0.35 + (s3 - Math.floor(s3)) * 0.45,
  };
});

export const SubtleGrain = ({ opacity = 0.035 }: { opacity?: number }) => {
  return (
    <svg
      width="100%"
      height="100%"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        opacity,
        zIndex: 14,
      }}
    >
      <defs>
        <pattern id="odin-subtle-grain" width="120" height="120" patternUnits="userSpaceOnUse">
          {GRAIN_DOTS.map((d, idx) => (
            <circle
              key={idx}
              cx={d.x}
              cy={d.y}
              r={d.r}
              fill={idx % 2 === 0 ? "#FFFFFF" : "#000000"}
              opacity={d.a}
            />
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#odin-subtle-grain)" />
    </svg>
  );
};

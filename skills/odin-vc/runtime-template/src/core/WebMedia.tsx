import type { CSSProperties } from "react";
import { Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_BODY, FONT_MONO } from "./fonts";
import type { TimingData } from "./types";

export function resolveProjectAsset(timing: TimingData, relPath: string): string {
  const cleanPrefix = (timing.assetPrefix ?? "active").replace(/^\/+|\/+$/g, "");
  const cleanRel = relPath.replace(/^\/+/, "");
  return staticFile(`${cleanPrefix}/${cleanRel}`);
}

export interface WebMediaVisualProps {
  timing: TimingData;
  src: string;
  variant?: "backdrop" | "card" | "circle";
  credit?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  kenBurns?: boolean;
  tintOpacity?: number;
  enterDelay?: number;
  borderColor?: string;
  style?: CSSProperties;
}

export const WebImage = ({
  timing,
  src,
  variant = "card",
  credit,
  x = 960,
  y = 480,
  width = 760,
  height = 460,
  kenBurns = true,
  tintOpacity = 0.45,
  enterDelay = 0,
  borderColor = "rgba(255, 255, 255, 0.24)",
  style,
}: WebMediaVisualProps) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const assetUrl = resolveProjectAsset(timing, src);

  const kbScale = kenBurns
    ? interpolate(frame, [0, Math.max(60, durationInFrames)], [1.0, 1.08], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 1;

  if (variant === "backdrop") {
    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          overflow: "hidden",
          pointerEvents: "none",
          ...style,
        }}
      >
        <Img
          src={assetUrl}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${kbScale})`,
            opacity: 1 - tintOpacity,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(6,10,24,0.52) 0%, rgba(6,10,24,0.28) 50%, rgba(6,10,24,0.72) 100%)",
          }}
        />
        {credit ? (
          <div
            style={{
              position: "absolute",
              right: 28,
              top: 20,
              fontFamily: FONT_MONO,
              fontSize: 12,
              color: "rgba(255,255,255,0.68)",
              backgroundColor: "rgba(8, 12, 28, 0.72)",
              padding: "4px 10px",
              borderRadius: 6,
            }}
          >
            {credit}
          </div>
        ) : null}
      </div>
    );
  }

  const pop = spring({
    frame: Math.max(0, frame - enterDelay),
    fps,
    config: { damping: 16, stiffness: 200, mass: 0.7 },
  });
  const isCircle = variant === "circle";
  const radius = isCircle ? Math.min(width, height) / 2 : 16;

  return (
    <div
      style={{
        position: "absolute",
        left: x - width / 2,
        top: y - height / 2,
        width,
        height,
        borderRadius: radius,
        overflow: "hidden",
        border: `3px solid ${borderColor}`,
        boxShadow: "0 22px 48px rgba(0, 0, 0, 0.45)",
        opacity: Math.min(1, pop * 1.8),
        transform: `scale(${0.86 + pop * 0.14})`,
        backgroundColor: "#0B1026",
        ...style,
      }}
    >
      <Img
        src={assetUrl}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${kbScale})`,
        }}
      />
      {credit && !isCircle ? (
        <div
          style={{
            position: "absolute",
            right: 12,
            bottom: 10,
            fontFamily: FONT_MONO,
            fontSize: 11,
            color: "rgba(248, 250, 252, 0.85)",
            backgroundColor: "rgba(8, 12, 28, 0.82)",
            padding: "4px 8px",
            borderRadius: 4,
          }}
        >
          {credit}
        </div>
      ) : null}
    </div>
  );
};

export interface WebClipProps extends WebMediaVisualProps {
  startFrom?: number;
  playbackRate?: number;
}

export const WebClip = ({
  timing,
  src,
  variant = "card",
  credit,
  x = 960,
  y = 480,
  width = 760,
  height = 460,
  startFrom = 0,
  playbackRate = 1,
  tintOpacity = 0.45,
  enterDelay = 0,
  borderColor = "rgba(255, 255, 255, 0.24)",
  style,
}: WebClipProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const assetUrl = resolveProjectAsset(timing, src);

  if (variant === "backdrop") {
    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          overflow: "hidden",
          pointerEvents: "none",
          ...style,
        }}
      >
        <OffthreadVideo
          muted
          src={assetUrl}
          startFrom={startFrom}
          playbackRate={playbackRate}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 1 - tintOpacity,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(6,10,24,0.52) 0%, rgba(6,10,24,0.28) 50%, rgba(6,10,24,0.72) 100%)",
          }}
        />
        {credit ? (
          <div
            style={{
              position: "absolute",
              right: 28,
              top: 20,
              fontFamily: FONT_MONO,
              fontSize: 12,
              color: "rgba(255,255,255,0.68)",
              backgroundColor: "rgba(8, 12, 28, 0.72)",
              padding: "4px 10px",
              borderRadius: 6,
            }}
          >
            {credit}
          </div>
        ) : null}
      </div>
    );
  }

  const pop = spring({
    frame: Math.max(0, frame - enterDelay),
    fps,
    config: { damping: 16, stiffness: 200, mass: 0.7 },
  });
  const isCircle = variant === "circle";
  const radius = isCircle ? Math.min(width, height) / 2 : 16;

  return (
    <div
      style={{
        position: "absolute",
        left: x - width / 2,
        top: y - height / 2,
        width,
        height,
        borderRadius: radius,
        overflow: "hidden",
        border: `3px solid ${borderColor}`,
        boxShadow: "0 22px 48px rgba(0, 0, 0, 0.45)",
        opacity: Math.min(1, pop * 1.8),
        transform: `scale(${0.86 + pop * 0.14})`,
        backgroundColor: "#0B1026",
        ...style,
      }}
    >
      <OffthreadVideo
        muted
        src={assetUrl}
        startFrom={startFrom}
        playbackRate={playbackRate}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
        }}
      />
      {credit && !isCircle ? (
        <div
          style={{
            position: "absolute",
            right: 12,
            bottom: 10,
            fontFamily: FONT_MONO,
            fontSize: 11,
            color: "rgba(248, 250, 252, 0.85)",
            backgroundColor: "rgba(8, 12, 28, 0.82)",
            padding: "4px 8px",
            borderRadius: 4,
          }}
        >
          {credit}
        </div>
      ) : null}
    </div>
  );
};

export const CommentaryCard = ({
  quote,
  source,
  author,
  frame,
  triggerFrame = 0,
  x = 960,
  y = 480,
  width = 620,
  accentColor = "#FFD166",
}: {
  quote: string;
  source: string;
  author?: string;
  frame: number;
  triggerFrame?: number;
  x?: number;
  y?: number;
  width?: number;
  accentColor?: string;
}) => {
  const { fps } = useVideoConfig();
  const local = frame - triggerFrame;
  if (local < 0) return null;

  const pop = spring({
    frame: local,
    fps,
    config: { damping: 16, stiffness: 200, mass: 0.7 },
  });

  return (
    <div
      style={{
        position: "absolute",
        left: x - width / 2,
        top: y - 110,
        width,
        backgroundColor: "rgba(8, 12, 28, 0.90)",
        border: "1px solid rgba(255, 255, 255, 0.18)",
        borderLeft: `6px solid ${accentColor}`,
        borderRadius: 12,
        padding: "22px 28px",
        boxShadow: "0 20px 44px rgba(0, 0, 0, 0.48)",
        opacity: Math.min(1, pop * 1.8),
        transform: `translateY(${(1 - pop) * 24}px)`,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          fontFamily: FONT_BODY,
          fontSize: 22,
          fontWeight: 500,
          lineHeight: 1.45,
          color: "#F8FAFC",
          marginBottom: 14,
        }}
      >
        “{quote}”
      </div>
      <div
        style={{
          fontFamily: FONT_MONO,
          fontSize: 13,
          fontWeight: 600,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: accentColor,
        }}
      >
        {author ? `${author} · ${source}` : source}
      </div>
    </div>
  );
};

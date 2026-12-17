import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_BODY, FONT_DISPLAY, FONT_MONO, loadHarmoraFonts } from "./fonts";

const EXPO_OUT = Easing.bezier(0.16, 1, 0.3, 1);

/**
 * Quantize the current Remotion frame to a lower stepped FPS (e.g. 8, 10, 12fps)
 * for tactile animation-on-2s/3s or choppy-motion contrast demos.
 */
export function usePosterizedFrame(targetFps: number): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (targetFps <= 0 || targetFps >= fps) return frame;
  const step = fps / targetFps;
  return Math.floor(frame / step) * step;
}

/**
 * Render-prop wrapper that delivers a quantized frame onto stepped FPS cadence.
 */
export const PosterizeFrame = ({
  targetFps,
  children,
}: {
  targetFps: number;
  children: (posterizedFrame: number) => ReactNode;
}) => {
  const stepped = usePosterizedFrame(targetFps);
  return <>{children(stepped)}</>;
};

/**
 * Clean expoOut blur-to-sharp + slide entrance. Automatically removes CSS filter
 * once settled (< 0.2px) so GPU overhead returns to zero.
 */
export const BlurReveal = ({
  startFrame = 0,
  durationFrames = 14,
  fromBlurPx = 10,
  fromY = 20,
  fromScale = 0.96,
  style,
  children,
}: {
  startFrame?: number;
  durationFrames?: number;
  fromBlurPx?: number;
  fromY?: number;
  fromScale?: number;
  style?: CSSProperties;
  children: ReactNode;
}) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [startFrame, startFrame + Math.max(1, durationFrames)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EXPO_OUT,
  });

  if (frame < startFrame) {
    return null;
  }

  const opacity = interpolate(t, [0, 0.55], [0, 1], { extrapolateRight: "clamp" });
  const blurPx = fromBlurPx * (1 - t);
  const y = fromY * (1 - t);
  const scale = fromScale + (1 - fromScale) * t;

  return (
    <div
      style={{
        opacity,
        transform: `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
        filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/**
 * Toggleable or keyframed optical Depth-of-Field background blur layer.
 * Applies subtle scale compensation when blurred so frame edges never halo.
 */
export const DepthBlurLayer = ({
  blurPx = 0,
  scaleCompensation = true,
  style,
  children,
}: {
  blurPx: number;
  scaleCompensation?: boolean;
  style?: CSSProperties;
  children: ReactNode;
}) => {
  const clamped = Math.max(0, Math.min(24, blurPx));
  const compScale = scaleCompensation && clamped > 0.2 ? 1 + clamped * 0.0055 : 1;

  return (
    <AbsoluteFill
      style={{
        overflow: "hidden",
        ...style,
      }}
    >
      <AbsoluteFill
        style={{
          transform: compScale > 1 ? `scale(${compScale.toFixed(4)})` : undefined,
          filter: clamped > 0.2 ? `blur(${clamped.toFixed(2)}px)` : undefined,
          willChange: clamped > 0.2 ? "filter, transform" : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * Multi-tap directional shutter smear wrapper (fast CSS/DOM alternative to heavy
 * full-screen SVG feGaussianBlur). Drops completely to zero cost when velocity is 0.
 */
export const DirectionalMotionBlur = ({
  velocityX = 0,
  velocityY = 0,
  taps = 5,
  maxSpreadPx = 36,
  children,
}: {
  velocityX?: number;
  velocityY?: number;
  taps?: number;
  maxSpreadPx?: number;
  children: ReactNode;
}) => {
  const mag = Math.hypot(velocityX, velocityY);
  if (mag < 0.8) {
    return <>{children}</>;
  }

  const clampedScale = Math.min(1, mag / 55);
  const dx = (velocityX / mag) * maxSpreadPx * clampedScale;
  const dy = (velocityY / mag) * maxSpreadPx * clampedScale;
  const tapCount = Math.max(3, Math.min(7, Math.round(taps)));
  const offsets: number[] = [];
  for (let i = 0; i < tapCount; i++) {
    offsets.push((i / (tapCount - 1)) - 0.5);
  }

  return (
    <AbsoluteFill>
      {offsets.map((u, idx) => {
        const distWeight = 1 - Math.abs(u) * 1.1;
        const opacity = Math.max(0.14, (distWeight / tapCount) * 1.85);
        return (
          <AbsoluteFill
            key={idx}
            style={{
              transform: `translate3d(${(dx * u).toFixed(2)}px, ${(dy * u).toFixed(2)}px, 0)`,
              opacity,
            }}
          >
            {children}
          </AbsoluteFill>
        );
      })}
    </AbsoluteFill>
  );
};

/**
 * Instant-attack exposure/impact flash overlay synced to crash hits or beat drops.
 */
export const ImpactFlash = ({
  triggerFrames,
  durationFrames = 7,
  peakOpacity = 0.55,
  color = "#FFFFFF",
}: {
  triggerFrames: number[];
  durationFrames?: number;
  peakOpacity?: number;
  color?: string;
}) => {
  const frame = useCurrentFrame();
  let opacity = 0;
  for (const tf of triggerFrames) {
    const local = frame - tf;
    if (local >= 0 && local <= durationFrames) {
      const decay = Math.pow(1 - local / Math.max(1, durationFrames), 2.2);
      opacity = Math.max(opacity, peakOpacity * decay);
    }
  }
  if (opacity <= 0.01) return null;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: color,
        opacity,
        mixBlendMode: "screen",
        pointerEvents: "none",
        zIndex: 40,
      }}
    />
  );
};

/**
 * Optical beat-pump wrapper combining instant brightness/contrast lift + micro-scale
 * decay on heavy hits or crash impacts.
 */
export const ExposureBlurFlash = ({
  triggerFrames,
  durationFrames = 8,
  peakBrightness = 1.45,
  peakScale = 1.045,
  children,
}: {
  triggerFrames: number[];
  durationFrames?: number;
  peakBrightness?: number;
  peakScale?: number;
  children: ReactNode;
}) => {
  const frame = useCurrentFrame();
  let env = 0;
  for (const tf of triggerFrames) {
    const local = frame - tf;
    if (local >= 0 && local <= durationFrames) {
      const hold = local <= 1 ? 1 : Math.pow(1 - (local - 1) / Math.max(1, durationFrames - 1), 2.1);
      env = Math.max(env, hold);
    }
  }

  if (env <= 0.01) return <>{children}</>;

  const brightness = 1 + (peakBrightness - 1) * env;
  const scale = 1 + (peakScale - 1) * env;
  const blur = env * 1.8;

  return (
    <AbsoluteFill
      style={{
        transform: `scale(${scale.toFixed(4)})`,
        filter: `brightness(${brightness.toFixed(3)})${blur > 0.2 ? ` blur(${blur.toFixed(2)}px)` : ""}`,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

/**
 * Brief horizontal RGB channel fringe overlay triggered on crash impacts or rewind glitches.
 */
export const ChromaticAberration = ({
  active,
  intensity = 1,
  offsetPx = 6,
  children,
}: {
  active: boolean;
  intensity?: number;
  offsetPx?: number;
  children: ReactNode;
}) => {
  const clamped = active ? Math.max(0, Math.min(1, intensity)) : 0;
  if (clamped <= 0.02) return <>{children}</>;

  const shift = offsetPx * clamped;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill>{children}</AbsoluteFill>
      <AbsoluteFill
        style={{
          transform: `translate3d(${shift.toFixed(1)}px, 0, 0)`,
          opacity: 0.24 * clamped,
          mixBlendMode: "screen",
          filter: "sepia(1) saturate(6) hue-rotate(-50deg)",
          pointerEvents: "none",
        }}
      >
        {children}
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          transform: `translate3d(${(-shift).toFixed(1)}px, 0, 0)`,
          opacity: 0.24 * clamped,
          mixBlendMode: "screen",
          filter: "sepia(1) saturate(6) hue-rotate(155deg)",
          pointerEvents: "none",
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * Deterministic circular iris clip-path mask.
 */
export const IrisMask = ({
  progress,
  centerX = "50%",
  centerY = "50%",
  maxRadiusPct = 78,
  children,
}: {
  progress: number;
  centerX?: string;
  centerY?: string;
  maxRadiusPct?: number;
  children: ReactNode;
}) => {
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 0.999) return <>{children}</>;
  const r = p * maxRadiusPct;
  return (
    <AbsoluteFill style={{ clipPath: `circle(${r.toFixed(2)}% at ${centerX} ${centerY})` }}>
      {children}
    </AbsoluteFill>
  );
};

/**
 * Deterministic horizontal or vertical slit shutter reveal mask.
 */
export const SlitMask = ({
  progress,
  axis = "horizontal",
  children,
}: {
  progress: number;
  axis?: "horizontal" | "vertical";
  children: ReactNode;
}) => {
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 0.999) return <>{children}</>;
  const insetPct = ((1 - p) * 50).toFixed(2);
  const clip =
    axis === "horizontal"
      ? `inset(${insetPct}% 0 ${insetPct}% 0)`
      : `inset(0 ${insetPct}% 0 ${insetPct}%)`;
  return <AbsoluteFill style={{ clipPath: clip }}>{children}</AbsoluteFill>;
};

/**
 * Crisp comic/editorial UI pill badge supporting both solid status pills
 * (e.g. "TIME FROZEN", "TIME REWIND") and live animated ON/OFF feature toggles
 * (e.g. "1/3 SHADOWS", "2/3 DEPTH BLUR", "3/3 MOTION BLUR").
 */
export const TogglePillBadge = ({
  label,
  variant = "toggle",
  enabled = true,
  toggleAtFrame,
  enterFrame = 0,
  accentColor = "#16A34A",
  statusBg = "#E63946",
  statusColor = "#FFFFFF",
  style,
}: {
  label: string;
  variant?: "toggle" | "status";
  enabled?: boolean;
  /** Optional frame at which the toggle slides from its opposite state to `enabled` */
  toggleAtFrame?: number;
  enterFrame?: number;
  accentColor?: string;
  statusBg?: string;
  statusColor?: string;
  style?: CSSProperties;
}) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const localEnter = frame - enterFrame;
  if (localEnter < 0) return null;

  const pop = spring({
    frame: localEnter,
    fps,
    config: { damping: 14, stiffness: 260, mass: 0.65 },
  });

  // Smooth thumb transition when toggleAtFrame is supplied
  let thumbPos = enabled ? 1 : 0;
  if (toggleAtFrame !== undefined) {
    const flip = spring({
      frame: Math.max(0, frame - toggleAtFrame),
      fps,
      config: { damping: 16, stiffness: 300, mass: 0.5 },
    });
    thumbPos = enabled ? flip : 1 - flip;
  }

  const isStatus = variant === "status";

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 16,
        padding: isStatus ? "14px 34px" : "12px 28px 12px 16px",
        borderRadius: 999,
        backgroundColor: isStatus ? statusBg : "#FFFFFF",
        border: "4px solid #141414",
        boxShadow: "0 8px 0 rgba(20, 20, 20, 0.22), 0 14px 28px rgba(0, 0, 0, 0.24)",
        transform: `scale(${(0.72 + pop * 0.28).toFixed(4)}) translateY(${((1 - pop) * -14).toFixed(1)}px)`,
        opacity: Math.min(1, pop * 2.2),
        fontFamily: FONT_DISPLAY,
        fontSize: 30,
        fontWeight: 800,
        letterSpacing: "0.04em",
        color: isStatus ? statusColor : "#141414",
        whiteSpace: "nowrap",
        userSelect: "none",
        ...style,
      }}
    >
      {!isStatus ? (
        <div
          style={{
            position: "relative",
            width: 68,
            height: 38,
            borderRadius: 999,
            backgroundColor: thumbPos > 0.5 ? accentColor : "#CBD5E1",
            border: "3px solid #141414",
            transition: "none",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 3,
              left: 3 + thumbPos * 28,
              width: 26,
              height: 26,
              borderRadius: "50%",
              backgroundColor: "#FFFFFF",
              border: "3px solid #141414",
              boxShadow: "0 2px 4px rgba(0,0,0,0.22)",
            }}
          />
        </div>
      ) : null}
      <span>{label}</span>
    </div>
  );
};

/**
 * Clean animated typing prompt card for showcasing AI/skill prompts cleanly inside Reels.
 */
export const PromptCard = ({
  header,
  promptText,
  startFrame = 0,
  typeStartFrame,
  charsPerSecond = 26,
  theme = "cream",
  width = 860,
  style,
}: {
  header: string;
  promptText: string;
  startFrame?: number;
  typeStartFrame?: number;
  charsPerSecond?: number;
  theme?: "cream" | "dark";
  width?: number;
  style?: CSSProperties;
}) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const local = frame - startFrame;
  if (local < 0) return null;

  const pop = spring({
    frame: local,
    fps,
    config: { damping: 15, stiffness: 220, mass: 0.7 },
  });

  const typeFrom = typeStartFrame ?? startFrame + 6;
  const elapsedSec = Math.max(0, (frame - typeFrom) / fps);
  const visibleCount = Math.min(promptText.length, Math.floor(elapsedSec * charsPerSecond));
  const shown = promptText.slice(0, visibleCount);
  const cursorOn = Math.floor(frame / Math.max(1, Math.round(fps * 0.25))) % 2 === 0;

  const isDark = theme === "dark";

  return (
    <div
      style={{
        width,
        backgroundColor: isDark ? "rgba(13, 18, 32, 0.94)" : "#FFF8EB",
        border: isDark ? "2px solid rgba(255,255,255,0.18)" : "4px solid #141414",
        borderRadius: 28,
        padding: "24px 32px 30px",
        boxShadow: isDark
          ? "0 24px 60px rgba(0,0,0,0.52)"
          : "0 12px 0 rgba(20, 20, 20, 0.2), 0 24px 48px rgba(0, 0, 0, 0.28)",
        transform: `scale(${(0.84 + pop * 0.16).toFixed(4)}) translateY(${((1 - pop) * 24).toFixed(1)}px)`,
        opacity: Math.min(1, (local + 1) / 3),
        ...style,
      }}
    >
      <div
        style={{
          fontFamily: FONT_MONO,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: "0.03em",
          color: isDark ? "#38BDF8" : "#9A4A10",
          marginBottom: 12,
        }}
      >
        {header}
      </div>
      <div
        style={{
          fontFamily: FONT_BODY,
          fontSize: 34,
          fontWeight: 700,
          lineHeight: 1.38,
          color: isDark ? "#F8FAFC" : "#141414",
          minHeight: 140,
          whiteSpace: "pre-wrap",
        }}
      >
        {shown}
        <span
          style={{
            display: "inline-block",
            width: 4,
            height: 34,
            marginLeft: 4,
            verticalAlign: "-4px",
            backgroundColor: isDark ? "#38BDF8" : "#E85D04",
            opacity: cursorOn ? 1 : 0,
          }}
        />
      </div>
    </div>
  );
};

/**
 * Seamless end-of-timeline loop bridge blending the closing window smoothly
 * toward the opening frame visual.
 */
export const LoopBridgeTransition = ({
  bridgeFrames = 12,
  openingVisual,
}: {
  bridgeFrames?: number;
  openingVisual: ReactNode;
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const start = Math.max(0, durationInFrames - bridgeFrames);
  if (frame < start) return null;

  const t = interpolate(frame, [start, durationInFrames - 1], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: EXPO_OUT,
  });

  return (
    <AbsoluteFill
      style={{
        opacity: t,
        pointerEvents: "none",
        zIndex: 45,
      }}
    >
      {openingVisual}
    </AbsoluteFill>
  );
};

import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  ATELIER_PALETTES,
  lerpRgbaOKLab,
  withAlpha,
  type AtelierPalette,
  type AtelierThemeName,
} from "./atelierPalettes";
import { FONT_BODY, FONT_DISPLAY, FONT_MONO, loadHarmoraFonts } from "./fonts";
import {
  SILK_CURVES,
  SILK_SPRINGS,
  organicBreath,
  sampleCurvedTravel,
  silkProgress,
  type SilkCurveName,
} from "./silkMotion";

// ============================================================================
// 1. SPECULAR GLASS CARD (GPU-SAFE APPLE LIQUID GLASS — ZERO backdropFilter)
// ============================================================================

export interface SpecularGlassCardProps {
  theme?: AtelierPalette | AtelierThemeName;
  radius?: number;
  elevation?: "flat" | "lifted" | "hero";
  /** Optional localized radial refraction tint near the top specular dome. */
  accentTint?: string;
  /** 0..1 sweeps a soft angled specular sheen across the surface via GPU translate3d. */
  glintProgress?: number;
  /** 0..1 focus / hover illumination (lifts card subtly & brightens rim + dome). */
  focusAmount?: number;
  padding?: string | number;
  style?: CSSProperties;
  innerStyle?: CSSProperties;
  children: ReactNode;
}

function resolveTheme(theme?: AtelierPalette | AtelierThemeName): AtelierPalette {
  if (!theme) return ATELIER_PALETTES.obsidianWarm;
  if (typeof theme === "string") {
    return ATELIER_PALETTES[theme] ?? ATELIER_PALETTES.obsidianWarm;
  }
  return theme;
}

function elevationShadow(
  elevation: "flat" | "lifted" | "hero",
  shadowBase: string,
  focusAmount: number
): string {
  const f = Math.max(0, Math.min(1, focusAmount));
  if (elevation === "flat") {
    return `0 1px 2px ${withAlpha(shadowBase, 0.25)}, 0 6px 18px -4px ${withAlpha(shadowBase, 0.22 + f * 0.1)}`;
  }
  if (elevation === "hero") {
    return [
      `0 1px 2px ${withAlpha(shadowBase, 0.42)}`,
      `0 14px 32px -6px ${withAlpha(shadowBase, 0.36 + f * 0.08)}`,
      `0 38px 78px -16px ${withAlpha(shadowBase, 0.48 + f * 0.1)}`,
    ].join(", ");
  }
  return [
    `0 1px 2px ${withAlpha(shadowBase, 0.34)}`,
    `0 10px 24px -5px ${withAlpha(shadowBase, 0.28 + f * 0.08)}`,
    `0 24px 52px -12px ${withAlpha(shadowBase, 0.36 + f * 0.08)}`,
  ].join(", ");
}

/**
 * GPU-safe Apple Liquid Glass / matte frosted surface.
 * Uses 2-layer 1px directional specular rim gradients, top inner catchlight,
 * multi-tier ambient elevation shadows, and pure-GPU diagonal glint sweep —
 * ZERO slow CSS `backdropFilter` and ZERO `<feGaussianBlur>`.
 */
export const SpecularGlassCard = ({
  theme,
  radius = 24,
  elevation = "lifted",
  accentTint,
  glintProgress = 0,
  focusAmount = 0,
  padding = "24px 28px",
  style,
  innerStyle,
  children,
}: SpecularGlassCardProps) => {
  const pal = resolveTheme(theme);
  const f = Math.max(0, Math.min(1, focusAmount));
  const glint = Math.max(0, Math.min(1, glintProgress));
  const isDark = pal.appearance === "dark";

  const rimTop =
    f > 0.01
      ? lerpRgbaOKLab(pal.rimHighlight, isDark ? "rgba(255,255,255,0.48)" : "rgba(255,255,255,1)", f)
      : pal.rimHighlight;
  const rimMid = isDark ? "rgba(255, 255, 255, 0.07)" : "rgba(255, 255, 255, 0.45)";
  const domeTint = accentTint ?? pal.accentGlow;
  const surfaceTop = f > 0.01 ? lerpRgbaOKLab(pal.surface1, pal.surface2, f * 0.7) : pal.surface1;

  const glintX = -140 + glint * 280; // percentage sweep
  const glintOpacity =
    glint > 0.01 && glint < 0.99
      ? Math.sin(glint * Math.PI) * (isDark ? 0.2 : 0.38)
      : 0;

  return (
    <div
      style={{
        position: "relative",
        borderRadius: radius,
        padding: 1.25,
        background: `linear-gradient(148deg, ${rimTop} 0%, ${rimMid} 38%, ${pal.rimShadow} 100%)`,
        boxShadow: elevationShadow(elevation, pal.shadowBase, f),
        transform: f > 0.005 ? `translate3d(0, ${(-4 * f).toFixed(2)}px, 0)` : undefined,
        boxSizing: "border-box",
        ...style,
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          borderRadius: Math.max(2, radius - 1.25),
          background: [
            `radial-gradient(ellipse 85% 52% at 50% 0%, ${domeTint} 0%, transparent 72%)`,
            `linear-gradient(176deg, ${surfaceTop} 0%, ${pal.surface0} 100%)`,
          ].join(", "),
          boxShadow: [
            `inset 0 1px 0 ${pal.innerCatchlight}`,
            `inset 0 -1px 0 ${isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)"}`,
          ].join(", "),
          padding,
          overflow: "hidden",
          boxSizing: "border-box",
          color: pal.inkPrimary,
          ...innerStyle,
        }}
      >
        {glintOpacity > 0.005 ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              background:
                "linear-gradient(112deg, transparent 32%, rgba(255,255,255,0.85) 50%, transparent 68%)",
              opacity: glintOpacity,
              transform: `translate3d(${glintX.toFixed(1)}%, 0, 0)`,
            }}
          />
        ) : null}
        <div style={{ position: "relative", zIndex: 1, width: "100%", height: "100%" }}>
          {children}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. SCULPTED SILK BACKDROP (3D-FEEL TUBULAR / RIBBON WAVE WALLPAPER)
// ============================================================================

export type SculptedBackdropVariant = "tubes" | "waves" | "alabaster" | "obsidian";

export interface SculptedSilkBackdropProps {
  theme?: AtelierPalette | AtelierThemeName;
  variant?: SculptedBackdropVariant;
  /** Number of sculpted ribbons/tubes (default 6). */
  ribbonCount?: number;
  /** Animation speed multiplier (default 1.0). */
  speed?: number;
  /** Optional subtle specular sheen boost (0..1). */
  sheen?: number;
  style?: CSSProperties;
}

/**
 * Deterministic 60fps sculpted 3D-feel satin/silk ribbon & tubular wallpaper.
 * Renders glossy pastel lavender, satin coral, pearlescent mint, clean alabaster,
 * or matte obsidian studio folds using multi-stop cylindrical shading gradients —
 * zero heavy SVG blur filters, razor-fast in headless Chromium.
 */
export const SculptedSilkBackdrop = ({
  theme,
  variant = "tubes",
  ribbonCount = 6,
  speed = 1.0,
  sheen = 0.85,
  style,
}: SculptedSilkBackdropProps) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const pal = resolveTheme(theme);
  const t = (frame / Math.max(1, fps)) * 0.55 * speed;

  const [stopLight, stopMid, stopDeep] = pal.silkStops;
  const count = Math.max(3, Math.min(10, Math.round(ribbonCount)));

  if (variant === "alabaster" || variant === "obsidian") {
    const breath = organicBreath(frame, fps, { ampX: 38, ampY: 28, speed: 0.7 * speed });
    const isLight = variant === "alabaster";
    const bgA = isLight ? "#FAF9F7" : "#0A0B0F";
    const bgB = isLight ? "#F1EDE6" : "#13151C";
    const poolA = isLight ? withAlpha(pal.ambientKey, 0.16) : withAlpha(pal.ambientKey, 0.18);
    const poolB = isLight ? withAlpha(pal.ambientFill, 0.14) : withAlpha(pal.ambientFill, 0.14);

    return (
      <AbsoluteFill
        style={{
          background: `linear-gradient(160deg, ${bgA} 0%, ${bgB} 100%)`,
          overflow: "hidden",
          ...style,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: "-15%",
            background: [
              `radial-gradient(ellipse 56% 48% at 30% 26%, ${poolA} 0%, transparent 72%)`,
              `radial-gradient(ellipse 52% 46% at 74% 72%, ${poolB} 0%, transparent 74%)`,
            ].join(", "),
            transform: `translate3d(${breath.x.toFixed(1)}px, ${breath.y.toFixed(1)}px, 0) scale(${(1 + (breath.scale - 1) * 4).toFixed(4)})`,
            pointerEvents: "none",
          }}
        />
      </AbsoluteFill>
    );
  }

  // Sculpted vertical cylindrical tubes (mh-user-01 / mh-user-02 DNA)
  // or flowing horizontal pearlescent silk waves (mh-user-03 DNA)
  const isVerticalTubes = variant === "tubes";
  const gradPrefix = `harmora-silk-${pal.name}-${variant}`;

  const ribbons = Array.from({ length: count }, (_, idx) => {
    const frac = idx / Math.max(1, count - 1);
    const phase = idx * 1.18 + 0.4;
    const swayA = Math.sin(t + phase) * 0.55 + Math.cos(t * 1.47 + phase * 1.3) * 0.45;
    const swayB = Math.cos(t * 0.82 + phase * 0.9) * 0.6 + Math.sin(t * 1.29 + phase) * 0.4;

    if (isVerticalTubes) {
      const bandW = (width / count) * 1.42;
      const baseX = (idx - 0.15) * (width / count);
      const xTop = baseX + swayA * width * 0.055;
      const xMid1 = baseX + swayB * width * 0.095;
      const xMid2 = baseX - swayA * width * 0.085;
      const xBot = baseX + swayB * width * 0.05;

      const d = [
        `M ${xTop.toFixed(1)} -60`,
        `C ${xMid1.toFixed(1)} ${(height * 0.34).toFixed(1)}, ${xMid2.toFixed(1)} ${(height * 0.66).toFixed(1)}, ${xBot.toFixed(1)} ${(height + 60).toFixed(1)}`,
        `L ${(xBot + bandW).toFixed(1)} ${(height + 60).toFixed(1)}`,
        `C ${(xMid2 + bandW * 1.06).toFixed(1)} ${(height * 0.66).toFixed(1)}, ${(xMid1 + bandW * 0.94).toFixed(1)} ${(height * 0.34).toFixed(1)}, ${(xTop + bandW).toFixed(1)} -60`,
        "Z",
      ].join(" ");

      return { id: idx, d, opacity: 0.78 + frac * 0.2 };
    }

    // Horizontal flowing silk ribbons ("waves")
    const bandH = (height / count) * 1.55;
    const baseY = (idx - 0.2) * (height / count);
    const yL = baseY + swayA * height * 0.06;
    const yM1 = baseY - swayB * height * 0.11;
    const yM2 = baseY + swayA * height * 0.1;
    const yR = baseY - swayB * height * 0.055;

    const d = [
      `M -60 ${yL.toFixed(1)}`,
      `C ${(width * 0.33).toFixed(1)} ${yM1.toFixed(1)}, ${(width * 0.67).toFixed(1)} ${yM2.toFixed(1)}, ${(width + 60).toFixed(1)} ${yR.toFixed(1)}`,
      `L ${(width + 60).toFixed(1)} ${(yR + bandH).toFixed(1)}`,
      `C ${(width * 0.67).toFixed(1)} ${(yM2 + bandH * 1.08).toFixed(1)}, ${(width * 0.33).toFixed(1)} ${(yM1 + bandH * 0.92).toFixed(1)}, -60 ${(yL + bandH).toFixed(1)}`,
      "Z",
    ].join(" ");

    return { id: idx, d, opacity: 0.74 + frac * 0.22 };
  });

  const specAlpha = Math.max(0.15, Math.min(1, sheen));

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(155deg, ${pal.canvasBase} 0%, ${pal.canvasDeep} 100%)`,
        overflow: "hidden",
        ...style,
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      >
        <defs>
          {ribbons.map((r) => {
            const shift = ((r.id * 17) % 24) - 12;
            return (
              <linearGradient
                key={r.id}
                id={`${gradPrefix}-${r.id}`}
                x1={isVerticalTubes ? "0%" : "12%"}
                y1={isVerticalTubes ? "10%" : "0%"}
                x2={isVerticalTubes ? "100%" : "88%"}
                y2={isVerticalTubes ? "90%" : "100%"}
              >
                <stop offset="0%" stopColor={stopDeep} stopOpacity="0.88" />
                <stop
                  offset={`${24 + shift * 0.3}%`}
                  stopColor={stopMid}
                  stopOpacity="0.96"
                />
                <stop
                  offset={`${52 + shift * 0.4}%`}
                  stopColor={stopLight}
                  stopOpacity={specAlpha}
                />
                <stop offset="78%" stopColor={stopMid} stopOpacity="0.94" />
                <stop offset="100%" stopColor={stopDeep} stopOpacity="0.9" />
              </linearGradient>
            );
          })}
        </defs>
        {ribbons.map((r) => (
          <path
            key={r.id}
            d={r.d}
            fill={`url(#${gradPrefix}-${r.id})`}
            opacity={r.opacity}
          />
        ))}
      </svg>

      {/* Soft studio keylight dome for cohesive depth */}
      <AbsoluteFill
        style={{
          background: [
            `radial-gradient(ellipse 74% 50% at 50% 18%, ${withAlpha(stopLight, 0.34 * specAlpha)} 0%, transparent 70%)`,
            `radial-gradient(ellipse 80% 52% at 50% 96%, ${withAlpha(stopDeep, 0.24)} 0%, transparent 72%)`,
          ].join(", "),
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

// ============================================================================
// 3. MORPH CARD (DETERMINISTIC FLIP SHARED-ELEMENT CONTAINER MORPH)
// ============================================================================

export interface MorphRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export interface MorphCardProps {
  from: MorphRect;
  to: MorphRect;
  /** 0..1 eased morph progress (typically from silkProgress or choreo.eval). */
  progress: number;
  theme?: AtelierPalette | AtelierThemeName;
  elevation?: "flat" | "lifted" | "hero";
  fromContent: ReactNode;
  toContent: ReactNode;
  /** Crossfade window within [0, 1] (default [0.22, 0.74]). */
  contentBlendWindow?: [number, number];
  /** Optional tiny <= 2.4px element-scoped micro-blur strictly during crossfade. */
  softContentSwap?: boolean;
  /** Trigger a diagonal specular glint sweep right through the morph midpoint. */
  glintOnMidpoint?: boolean;
  padding?: string | number;
  style?: CSSProperties;
}

/**
 * Shared-element UI container morph (e.g., compact pill -> expanded glass sheet -> modal).
 * Smoothly interpolates position, size, corner radius, and inner content with zero jump cuts.
 */
export const MorphCard = ({
  from,
  to,
  progress,
  theme,
  elevation = "hero",
  fromContent,
  toContent,
  contentBlendWindow = [0.22, 0.74],
  softContentSwap = true,
  glintOnMidpoint = true,
  padding = 0,
  style,
}: MorphCardProps) => {
  const p = Math.max(0, Math.min(1, progress));
  const x = from.x + (to.x - from.x) * p;
  const y = from.y + (to.y - from.y) * p;
  const width = from.width + (to.width - from.width) * p;
  const height = from.height + (to.height - from.height) * p;
  const radius = from.radius + (to.radius - from.radius) * p;

  const [wStart, wEnd] = contentBlendWindow;
  const swapT = interpolate(p, [wStart, wEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SILK_CURVES.editorialCalm,
  });

  const fromOpacity = Math.max(0, 1 - swapT * 1.25);
  const toOpacity = Math.max(0, Math.min(1, (swapT - 0.15) / 0.85));
  const fromBlur = softContentSwap ? swapT * 2.4 : 0;
  const toBlur = softContentSwap ? (1 - swapT) * 2.4 : 0;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width,
        height,
        transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`,
        ...style,
      }}
    >
      <SpecularGlassCard
        theme={theme}
        radius={radius}
        elevation={elevation}
        glintProgress={glintOnMidpoint ? p : 0}
        padding={padding}
        style={{ width: "100%", height: "100%" }}
      >
        {fromOpacity > 0.01 ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: fromOpacity,
              transform: `scale(${(1 - swapT * 0.04).toFixed(4)})`,
              filter: fromBlur > 0.15 ? `blur(${fromBlur.toFixed(2)}px)` : undefined,
              pointerEvents: "none",
            }}
          >
            {fromContent}
          </div>
        ) : null}
        {toOpacity > 0.01 ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: toOpacity,
              transform: `scale(${(0.96 + swapT * 0.04).toFixed(4)})`,
              filter: toBlur > 0.15 ? `blur(${toBlur.toFixed(2)}px)` : undefined,
            }}
          >
            {toContent}
          </div>
        ) : null}
      </SpecularGlassCard>
    </div>
  );
};

// ============================================================================
// 4. ORBITAL RING (RADIAL HAPTIC CROWN DOTS OR ORBITING ICON WHEEL)
// ============================================================================

export interface OrbitalRingProps {
  /** Number of radial dots when `items` is not provided (default 24, matching mh-user-02). */
  count?: number;
  /** Optional custom icon/badge nodes arranged radially (e.g. 12 icons like mh-user-03). */
  items?: ReactNode[];
  /** Ring radius in px (default 210). */
  radiusPx?: number;
  /** 0..1 progressive clockwise illumination progress (for haptic detent ring). */
  progress?: number;
  /** Frame when the ring bursts/expands into view. */
  enterFrame?: number;
  /** Continuous slow angular orbit speed in deg/sec (default 14 for items, 0 for crown dots). */
  orbitDegPerSec?: number;
  /** Dot size in px when using dot mode (default 14). */
  dotSize?: number;
  theme?: AtelierPalette | AtelierThemeName;
  activeColor?: string;
  inactiveColor?: string;
  /** Optional centered label/metric inside the ring. */
  centerContent?: ReactNode;
  style?: CSSProperties;
}

/**
 * Dual-mode radial ring primitive:
 * - Dot-crown mode (`count={24}`, `progress`): Apple Watch Digital Crown style progressive glow + detent pop.
 * - Icon-orbit mode (`items={[...]}`): 12-item smooth orbital constellation around a centered hero headline.
 */
export const OrbitalRing = ({
  count = 24,
  items,
  radiusPx = 210,
  progress = 1,
  enterFrame = 0,
  orbitDegPerSec,
  dotSize = 14,
  theme,
  activeColor,
  inactiveColor,
  centerContent,
  style,
}: OrbitalRingProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = resolveTheme(theme);

  const local = frame - enterFrame;
  if (local < 0) return null;

  const isIconMode = Array.isArray(items) && items.length > 0;
  const total = isIconMode ? items.length : Math.max(4, count);
  const resolvedOrbit = orbitDegPerSec ?? (isIconMode ? 14 : 0);
  const orbitDeg = (frame / Math.max(1, fps)) * resolvedOrbit;

  const expand = silkProgress(frame, fps, {
    startFrame: enterFrame,
    springPreset: "appleUI",
  });

  const activeHex = activeColor ?? pal.accent;
  const idleHex =
    inactiveColor ??
    (pal.appearance === "dark" ? "rgba(255,255,255,0.16)" : "rgba(26,26,30,0.14)");

  const litFloat = Math.max(0, Math.min(1, progress)) * total;
  const activeIdx = Math.min(total - 1, Math.floor(litFloat));
  const boxSize = radiusPx * 2 + 120;

  return (
    <div
      style={{
        position: "relative",
        width: boxSize,
        height: boxSize,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      {Array.from({ length: total }, (_, idx) => {
        const baseAngle = -90 + (idx / total) * 360 + orbitDeg;
        const rad = (baseAngle * Math.PI) / 180;
        const itemR = radiusPx * expand.value;
        const x = Math.cos(rad) * itemR;
        const y = Math.sin(rad) * itemR;

        if (isIconMode) {
          const itemSpring = spring({
            frame: Math.max(0, local - Math.round((idx / total) * 8)),
            fps,
            config: SILK_SPRINGS.appleUI,
          });
          return (
            <div
              key={idx}
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) scale(${itemSpring.toFixed(4)})`,
                opacity: Math.min(1, itemSpring * 1.8),
              }}
            >
              {items[idx]}
            </div>
          );
        }

        const isLit = idx < litFloat;
        const isHead = isLit && idx === activeIdx && progress > 0 && progress < 1;
        const dotScale = isHead ? 1.38 : isLit ? 1.08 : 0.88;

        return (
          <div
            key={idx}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: dotSize,
              height: dotSize,
              borderRadius: "50%",
              backgroundColor: isLit ? activeHex : idleHex,
              boxShadow: isLit
                ? `0 0 ${isHead ? 18 : 10}px ${withAlpha(activeHex, isHead ? 0.65 : 0.35)}`
                : undefined,
              transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) scale(${(dotScale * expand.clamped).toFixed(4)})`,
              opacity: expand.clamped,
            }}
          />
        );
      })}

      {centerContent ? (
        <div
          style={{
            position: "relative",
            zIndex: 2,
            textAlign: "center",
            transform: `scale(${(0.92 + expand.clamped * 0.08).toFixed(4)})`,
            opacity: expand.clamped,
          }}
        >
          {centerContent}
        </div>
      ) : null}
    </div>
  );
};

// ============================================================================
// 5. INTERACTIVE CURSOR (ARC-LENGTH BEZIER + CLICK RIPPLE + PROXIMITY HOOK)
// ============================================================================

export interface CursorWaypoint {
  frame: number;
  x: number;
  y: number;
  /** Trigger tactile click depression + soft concentric ripple at this waypoint. */
  click?: boolean;
  /** Perpendicular arc curvature in px (default 44px organic curve). */
  arcBowPx?: number;
  curve?: SilkCurveName;
}

export interface CursorEvalState {
  x: number;
  y: number;
  tiltDeg: number;
  pressAmount: number; // 0..1 during tactile click depression
  visible: boolean;
}

export function evaluateCursorState(
  frame: number,
  fps: number,
  waypoints: CursorWaypoint[]
): CursorEvalState {
  if (!waypoints || waypoints.length === 0) {
    return { x: 0, y: 0, tiltDeg: 0, pressAmount: 0, visible: false };
  }

  const sorted = [...waypoints].sort((a, b) => a.frame - b.frame);
  let x = sorted[0].x;
  let y = sorted[0].y;
  let tiltDeg = 0;

  if (frame <= sorted[0].frame) {
    x = sorted[0].x;
    y = sorted[0].y;
  } else if (frame >= sorted[sorted.length - 1].frame) {
    x = sorted[sorted.length - 1].x;
    y = sorted[sorted.length - 1].y;
  } else {
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (frame >= a.frame && frame <= b.frame) {
        const span = Math.max(1, b.frame - a.frame);
        const rawT = (frame - a.frame) / span;
        const ease = SILK_CURVES[b.curve ?? "liquidGlide"];
        const u = ease(rawT);
        const prevU = ease(Math.max(0, rawT - 1 / span));
        const speed = (u - prevU) * (Math.max(1, fps) / 30);
        const sample = sampleCurvedTravel(u, [a.x, a.y], [b.x, b.y], b.arcBowPx ?? 44);
        x = sample.x;
        y = sample.y;
        tiltDeg = Math.max(-9, Math.min(9, sample.tangentX * speed * 120));
        break;
      }
    }
  }

  // Tactile click depression envelope (fast press down + silky release ~0.16s)
  let pressAmount = 0;
  const pressDur = Math.max(4, Math.round(fps * 0.16));
  for (const wp of sorted) {
    if (!wp.click) continue;
    const dt = frame - wp.frame;
    if (dt >= 0 && dt <= pressDur) {
      const u = dt / pressDur;
      const env = u < 0.25 ? u / 0.25 : Math.pow(1 - (u - 0.25) / 0.75, 1.8);
      pressAmount = Math.max(pressAmount, env);
    }
  }

  return { x, y, tiltDeg, pressAmount, visible: true };
}

/**
 * Pure deterministic helper so any `SpecularGlassCard` or button can auto-illuminate
 * (`focusAmount`) as the `InteractiveCursor` glides near or clicks it.
 */
export function evaluateCursorProximity(
  frame: number,
  fps: number,
  waypoints: CursorWaypoint[],
  targetRect: { x: number; y: number; width: number; height: number },
  haloRadiusPx = 90
): { hover: number; pressed: number; cursorPos: { x: number; y: number } } {
  const c = evaluateCursorState(frame, fps, waypoints);
  if (!c.visible) {
    return { hover: 0, pressed: 0, cursorPos: { x: 0, y: 0 } };
  }

  const clampedX = Math.max(targetRect.x, Math.min(targetRect.x + targetRect.width, c.x));
  const clampedY = Math.max(targetRect.y, Math.min(targetRect.y + targetRect.height, c.y));
  const dist = Math.hypot(c.x - clampedX, c.y - clampedY);
  const hover = dist <= 0 ? 1 : Math.max(0, 1 - dist / Math.max(1, haloRadiusPx));
  const smoothHover = hover * hover * (3 - 2 * hover);

  return {
    hover: smoothHover,
    pressed: smoothHover > 0.65 ? c.pressAmount : 0,
    cursorPos: { x: c.x, y: c.y },
  };
}

export interface InteractiveCursorProps {
  waypoints: CursorWaypoint[];
  size?: number;
  theme?: AtelierPalette | AtelierThemeName;
  showHalo?: boolean;
  /** Optional entrance fade-in frame (default first waypoint frame - 8). */
  enterFrame?: number;
  /** Optional exit fade-out frame. */
  exitFrame?: number;
  zIndex?: number;
}

/**
 * Organic macOS-inspired interactive cursor with arc-length Bezier travel,
 * velocity-banked micro-tilt, soft ambient hover halo, press depression,
 * and concentric feathered click ripples.
 */
export const InteractiveCursor = ({
  waypoints,
  size = 34,
  theme,
  showHalo = true,
  enterFrame,
  exitFrame,
  zIndex = 30,
}: InteractiveCursorProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = resolveTheme(theme);

  if (!waypoints || waypoints.length === 0) return null;
  const sorted = [...waypoints].sort((a, b) => a.frame - b.frame);
  const firstFrame = enterFrame ?? Math.max(0, sorted[0].frame - Math.round(fps * 0.2));

  if (frame < firstFrame) return null;
  const enterAlpha = interpolate(frame, [firstFrame, firstFrame + Math.round(fps * 0.16)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SILK_CURVES.silkOut,
  });
  const exitAlpha =
    exitFrame !== undefined
      ? interpolate(frame, [exitFrame, exitFrame + Math.round(fps * 0.2)], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: SILK_CURVES.whisperExit,
        })
      : 1;
  const alpha = enterAlpha * exitAlpha;
  if (alpha <= 0.005) return null;

  const state = evaluateCursorState(frame, fps, sorted);
  const rippleDur = Math.max(12, Math.round(fps * 0.48));
  const clickScale = 1 - state.pressAmount * 0.12;
  const pointerFill = pal.appearance === "dark" ? "#F4F3EF" : "#141418";
  const pointerStroke = pal.appearance === "dark" ? "#141418" : "#FFFFFF";

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        zIndex,
        opacity: alpha,
      }}
    >
      {/* Concentric soft click ripples */}
      {sorted.map((wp, idx) => {
        if (!wp.click) return null;
        const dt = frame - wp.frame;
        if (dt < 0 || dt > rippleDur) return null;
        const t = SILK_CURVES.silkOut(dt / rippleDur);
        const r1 = 10 + t * 54;
        const r2 = 6 + t * 34;
        const op1 = Math.max(0, (1 - t) * 0.62);
        const op2 = Math.max(0, (1 - t * 1.15) * 0.35);

        return (
          <div key={idx}>
            <div
              style={{
                position: "absolute",
                left: wp.x,
                top: wp.y,
                width: r1 * 2,
                height: r1 * 2,
                borderRadius: "50%",
                border: `2px solid ${pal.accent}`,
                opacity: op1,
                transform: "translate(-50%, -50%)",
              }}
            />
            {op2 > 0.01 ? (
              <div
                style={{
                  position: "absolute",
                  left: wp.x,
                  top: wp.y,
                  width: r2 * 2,
                  height: r2 * 2,
                  borderRadius: "50%",
                  background: `radial-gradient(circle, ${withAlpha(pal.accent, 0.38)} 0%, transparent 72%)`,
                  opacity: op2,
                  transform: "translate(-50%, -50%)",
                }}
              />
            ) : null}
          </div>
        );
      })}

      {/* Ambient hover halo */}
      {showHalo ? (
        <div
          style={{
            position: "absolute",
            left: state.x,
            top: state.y,
            width: size * 2.6,
            height: size * 2.6,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${withAlpha(pal.accent, 0.24)} 0%, transparent 68%)`,
            transform: "translate(-50%, -50%)",
          }}
        />
      ) : null}

      {/* Crisp macOS vector pointer */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        style={{
          position: "absolute",
          left: state.x,
          top: state.y,
          transform: `translate(-3px, -2px) rotate(${state.tiltDeg.toFixed(2)}deg) scale(${clickScale.toFixed(4)})`,
          transformOrigin: "3px 2px",
          filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.30))",
        }}
      >
        <path
          d="M 4 2.5 L 4 23 L 9.5 17.8 L 13.4 25.4 L 16.5 23.8 L 12.6 16.2 L 20.5 16.2 Z"
          fill={pointerFill}
          stroke={pointerStroke}
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

// ============================================================================
// 6. TACTILE SWITCH (APPLE GLASS/MATTE SUCCESSOR TO COMIC TogglePillBadge)
// ============================================================================

export interface TactileSwitchProps {
  label: string;
  enabled: boolean;
  toggleAtFrame?: number;
  enterFrame?: number;
  theme?: AtelierPalette | AtelierThemeName;
  accentColor?: string;
  style?: CSSProperties;
}

/**
 * Refined glass/matte tactile toggle switch — OKLab track transition,
 * Apple Liquid Glass specular pill shell, and `SILK_SPRINGS.liquidPop` thumb glide.
 */
export const TactileSwitch = ({
  label,
  enabled,
  toggleAtFrame,
  enterFrame = 0,
  theme,
  accentColor,
  style,
}: TactileSwitchProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = resolveTheme(theme);

  const localEnter = frame - enterFrame;
  if (localEnter < 0) return null;

  const enter = silkProgress(frame, fps, {
    startFrame: enterFrame,
    springPreset: "appleUI",
  });

  let thumbPos = enabled ? 1 : 0;
  if (toggleAtFrame !== undefined) {
    const flip = spring({
      frame: Math.max(0, frame - toggleAtFrame),
      fps,
      config: SILK_SPRINGS.liquidPop,
    });
    thumbPos = enabled ? flip : 1 - flip;
  }

  const onColor = accentColor ?? pal.accent;
  const offColor =
    pal.appearance === "dark" ? "rgba(255,255,255,0.16)" : "rgba(26,26,30,0.16)";
  const trackBg = lerpRgbaOKLab(offColor, onColor, Math.max(0, Math.min(1, thumbPos)));

  return (
    <div
      style={{
        display: "inline-block",
        transform: `translate3d(0, ${((1 - enter.value) * 14).toFixed(2)}px, 0) scale(${(0.9 + enter.value * 0.1).toFixed(4)})`,
        opacity: Math.min(1, enter.clamped * 2),
        ...style,
      }}
    >
      <SpecularGlassCard
        theme={pal}
        radius={999}
        elevation="lifted"
        focusAmount={Math.max(0, Math.min(1, thumbPos)) * 0.45}
        padding="12px 26px 12px 14px"
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 16,
            whiteSpace: "nowrap",
          }}
        >
          <div
            style={{
              position: "relative",
              width: 58,
              height: 34,
              borderRadius: 999,
              backgroundColor: trackBg,
              boxShadow: `inset 0 1px 2px rgba(0,0,0,0.22)${thumbPos > 0.3 ? `, 0 0 16px ${withAlpha(onColor, 0.38 * thumbPos)}` : ""}`,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                position: "absolute",
                top: 3,
                left: 3 + thumbPos * 24,
                width: 28,
                height: 28,
                borderRadius: "50%",
                background: "linear-gradient(180deg, #FFFFFF 0%, #F1F1F3 100%)",
                boxShadow: "0 2px 6px rgba(0,0,0,0.28), inset 0 1px 0 #FFFFFF",
              }}
            />
          </div>
          <span
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: 26,
              fontWeight: 600,
              letterSpacing: "-0.02em",
              color: pal.inkPrimary,
            }}
          >
            {label}
          </span>
        </div>
      </SpecularGlassCard>
    </div>
  );
};

// ============================================================================
// 7. LUMINOUS PROMPT CARD (MACOS GLASS SUCCESSOR TO FLAT PromptCard)
// ============================================================================

export interface LuminousPromptCardProps {
  header?: string;
  promptText: string;
  startFrame?: number;
  typeStartFrame?: number;
  charsPerSecond?: number;
  theme?: AtelierPalette | AtelierThemeName;
  width?: number;
  /** Render authentic macOS traffic-light window controls. */
  showWindowDots?: boolean;
  /** Optional send/action pill label at bottom-right (e.g. "Send" or "Run"). */
  actionLabel?: string;
  /** Optional frame when action pill illuminates/presses. */
  actionTriggerFrame?: number;
  style?: CSSProperties;
}

/**
 * Museum-grade live-typing prompt/composer card using `SpecularGlassCard`,
 * smoothly cosine-breathing vertical caret, optional macOS traffic lights,
 * and tactile action pill.
 */
export const LuminousPromptCard = ({
  header,
  promptText,
  startFrame = 0,
  typeStartFrame,
  charsPerSecond = 26,
  theme,
  width = 860,
  showWindowDots = true,
  actionLabel,
  actionTriggerFrame,
  style,
}: LuminousPromptCardProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pal = resolveTheme(theme);

  const local = frame - startFrame;
  if (local < 0) return null;

  const enter = silkProgress(frame, fps, {
    startFrame,
    springPreset: "appleUI",
  });

  const typeFrom = typeStartFrame ?? startFrame + Math.round(fps * 0.18);
  const elapsedSec = Math.max(0, (frame - typeFrom) / Math.max(1, fps));
  const visibleCount = Math.min(promptText.length, Math.floor(elapsedSec * charsPerSecond));
  const shown = promptText.slice(0, visibleCount);

  // Smooth soothing caret breath (never harsh binary square wave)
  const caretAlpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.cos((frame / Math.max(1, fps)) * Math.PI * 2.2));

  const actionPulse =
    actionTriggerFrame !== undefined && frame >= actionTriggerFrame
      ? silkProgress(frame, fps, { startFrame: actionTriggerFrame, springPreset: "liquidPop" }).clamped
      : 0;

  return (
    <div
      style={{
        width,
        transform: `translate3d(0, ${((1 - enter.value) * 24).toFixed(2)}px, 0) scale(${(0.92 + enter.value * 0.08).toFixed(4)})`,
        opacity: Math.min(1, enter.clamped * 2.2),
        ...style,
      }}
    >
      <SpecularGlassCard
        theme={pal}
        radius={28}
        elevation="hero"
        glintProgress={enter.clamped * 0.85}
        padding="24px 30px 28px"
      >
        {showWindowDots || header ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              marginBottom: 16,
            }}
          >
            {showWindowDots ? (
              <div style={{ display: "inline-flex", gap: 8 }}>
                <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FF5F56" }} />
                <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FFBD2E" }} />
                <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#27C93F" }} />
              </div>
            ) : null}
            {header ? (
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 18,
                  fontWeight: 500,
                  letterSpacing: "0.04em",
                  color: pal.inkSecondary,
                }}
              >
                {header}
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          style={{
            fontFamily: FONT_BODY,
            fontSize: 36,
            fontWeight: 600,
            lineHeight: 1.34,
            letterSpacing: "-0.025em",
            color: pal.inkPrimary,
            minHeight: 108,
            whiteSpace: "pre-wrap",
          }}
        >
          {shown}
          <span
            style={{
              display: "inline-block",
              width: 3,
              height: 36,
              borderRadius: 2,
              marginLeft: 4,
              verticalAlign: "-5px",
              backgroundColor: pal.accent,
              opacity: caretAlpha,
            }}
          />
        </div>

        {actionLabel ? (
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
            <div
              style={{
                padding: "10px 22px",
                borderRadius: 999,
                backgroundColor: pal.accent,
                color: pal.appearance === "dark" ? "#0B0C10" : "#FFFFFF",
                fontFamily: FONT_DISPLAY,
                fontSize: 20,
                fontWeight: 700,
                letterSpacing: "-0.01em",
                transform: `scale(${(1 - Math.sin(actionPulse * Math.PI) * 0.08).toFixed(4)})`,
                boxShadow: `0 6px 18px ${withAlpha(pal.accent, 0.36)}`,
              }}
            >
              {actionLabel}
            </div>
          </div>
        ) : null}
      </SpecularGlassCard>
    </div>
  );
};

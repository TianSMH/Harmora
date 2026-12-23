import {
  useMemo,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  ATELIER_PALETTES,
  AtelierThemeContext,
  COLOR_WORLDS,
  ColorWorldContext,
  evaluateAtelierTheme,
  evaluateColorWorld,
  isColorWorldName,
  withAlpha,
  type AtelierPalette,
  type AtelierThemeName,
  type AtelierThemeSegment,
  type ClimaxPolarityShiftConfig,
  type ColorWorld,
  type ColorWorldName,
  type ColorWorldStateSegment,
  type ResolvedColorWorld,
} from "./atelierPalettes";
import { organicBreath } from "./silkMotion";
import {
  SculptedSilkBackdrop,
  VolumetricLightStage,
  type VolumetricLightStageProps,
} from "./surfaces";
import type { TimingData } from "./types";

export { useAtelierTheme, useColorWorld } from "./atelierPalettes";

// ============================================================================
// PRE-BAKED DETERMINISTIC 12FPS LIVING FILM GRAIN (ZERO feTurbulence / BLUR)
// ============================================================================

function buildGrainTileDataUri(size = 128, specks = 240): string {
  const parts: string[] = [];
  for (let i = 0; i < specks; i++) {
    const h1 = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 1.912) * 43758.5453;
    const h3 = Math.sin(i * 37.719 + 9.431) * 43758.5453;
    const x = Math.floor((h1 - Math.floor(h1)) * size);
    const y = Math.floor((h2 - Math.floor(h2)) * size);
    const f3 = h3 - Math.floor(h3);
    const w = f3 > 0.72 ? 2 : 1;
    const h = f3 < 0.28 ? 2 : 1;
    const fill = i % 2 === 0 ? "#ffffff" : "#000000";
    const alpha = (0.18 + f3 * 0.42).toFixed(2);
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${alpha}"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${parts.join("")}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const GRAIN_TILE_URI = buildGrainTileDataUri(128, 240);

export interface CinemaGrainProps {
  opacity?: number;
  /** Cadence in fps at which the deterministic grain tile steps (default 12fps). */
  stepFps?: number;
  blendMode?: "overlay" | "soft-light" | "normal";
  zIndex?: number;
}

/**
 * Authentic living 12fps film grain at ~0.1ms/frame GPU cost.
 * Uses a single cached 128x128 monochrome noise tile shifted by golden-ratio
 * integer offsets + quadrant flips on stepped frames (zero static dirty-lens pattern,
 * zero heavy SVG filter overhead).
 */
export const CinemaGrain = ({
  opacity = 0.038,
  stepFps = 12,
  blendMode = "soft-light",
  zIndex = 16,
}: CinemaGrainProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (opacity <= 0.001) return null;

  const safeFps = Math.max(1, fps);
  const stepIdx = stepFps > 0 ? Math.floor((frame / safeFps) * stepFps) : 0;
  const offX = (stepIdx * 79) % 128;
  const offY = (stepIdx * 47) % 128;
  const flipX = stepIdx % 2 === 0 ? 1 : -1;
  const flipY = (stepIdx >> 1) % 2 === 0 ? 1 : -1;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        zIndex,
        opacity,
        mixBlendMode: blendMode,
        backgroundImage: GRAIN_TILE_URI,
        backgroundRepeat: "repeat",
        backgroundSize: "128px 128px",
        backgroundPosition: `${offX}px ${offY}px`,
        transform: `scale(${flipX}, ${flipY})`,
      }}
    />
  );
};

// ============================================================================
// AMBIENT LIGHT STAGE (SINGLE COLORWORLD LAW + VOLUMETRIC RAYS + VEIL + OVERLAYS)
// ============================================================================

export interface LightPoolSpec {
  /** Base normalized X center (0..1). */
  x: number;
  /** Base normalized Y center (0..1). */
  y: number;
  /** Pool radius in % of viewport (e.g. 56). */
  radiusPct: number;
  color: string;
  opacity: number;
  /** Slow GPU drift amplitude in % of viewport (default 5). */
  driftAmpPct?: number;
  phase?: number;
}

export interface LightPulseEvent {
  frame: number;
  durationFrames: number;
  intensity: number;
}

export interface AmbientLightStageProps {
  timing?: TimingData;
  /**
   * Single Cohesive ColorWorld Law (RECOMMENDED):
   * Locks the entire reel to ONE ±18° hue / ±0.14 OKLab ΔL world with smooth
   * `establish` (Full Sculpted) <-> `focus` (80-88% Tinted Pearl/Paper Veil) <-> `climax` states.
   */
  colorWorld?: ColorWorldName | ColorWorld;
  /** Timeline-keyframed `establish / focus / climax` lighting/veil states inside `colorWorld`. */
  colorWorldStates?: ColorWorldStateSegment[];
  /** Optional single motivated climax polarity shift (strictly >= 42f smooth lighting crossfade). */
  climaxPolarityShift?: ClimaxPolarityShiftConfig;
  /**
   * Enable 60fps GPU-safe Volumetric Studio God-Rays & Anisotropic Satin Caustics
   * (defaults to `true` when `colorWorld` is set, `false` for legacy `theme` scenes).
   */
  volumetricLights?: boolean | Omit<VolumetricLightStageProps, "zIndex">;
  /** Optional scalar multiplier for volumetric god-rays & caustics. */
  volumetricIntensity?: number;
  /** Legacy static theme name or full palette (ignored if `colorWorld` is set). */
  theme?: AtelierThemeName | ColorWorldName | AtelierPalette;
  /** Legacy timeline-keyframed theme transitions interpolated smoothly in OKLab. */
  themeSegments?: AtelierThemeSegment[];
  /** Crossfade length between states/segments in frames (default ~0.55s). */
  themeTransitionFrames?: number;
  /** Backdrop style: soft radial pools or sculpted 3D silk tubes/waves. */
  backdropMode?: "pools" | "tubes" | "waves" | "alabaster" | "obsidian";
  /** Optional custom radial light pools (used in "pools" mode or layered softly over silk). */
  lightPools?: LightPoolSpec[];
  /** Ambient bloom pulses emitted by `compileChoreography().lightPulses`. */
  lightPulses?: LightPulseEvent[];
  /** Optional subtle architectural grid texture. */
  backdropGrid?: "none" | "dots" | "hairline" | "radialReticle";
  gridOpacity?: number;
  vignetteStrength?: number;
  grainOpacity?: number;
  grainFps?: number;
  /** Opt-in whisper-thin 2.5px progress hairline at top edge (default false). */
  showProgressHairline?: boolean;
  /** Screen-space overlays (WhisperCaptions, ReelCaptions, AudioMix, HUDs) hoisted cleanly above vignette & grain. */
  overlays?: ReactNode;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Museum-grade continuous visual stage enforcing the **Single Cohesive ColorWorld Law**.
 * Combines ±18°-locked ColorWorlds (`establish` Full Sculpted ↔ `focus` 80–88% Tinted Veil ↔ `climax`),
 * deterministic 60fps `VolumetricLightStage` god-rays & anisotropic satin caustics (ZERO `backdropFilter`,
 * ZERO `<feGaussianBlur>`), 12fps `CinemaGrain`, and a dedicated `overlays` slot hoisted above vignette & grain.
 */
export const AmbientLightStage = ({
  timing,
  colorWorld,
  colorWorldStates,
  climaxPolarityShift,
  volumetricLights,
  volumetricIntensity,
  theme = "obsidianWarm",
  themeSegments,
  themeTransitionFrames,
  backdropMode,
  lightPools,
  lightPulses,
  backdropGrid = "none",
  gridOpacity = 0.045,
  vignetteStrength,
  grainOpacity = 0.036,
  grainFps = 12,
  showProgressHairline = false,
  overlays,
  style,
  children,
}: AmbientLightStageProps) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();

  const resolvedWorld: ResolvedColorWorld = useMemo(() => {
    if (colorWorld) {
      return evaluateColorWorld(frame, colorWorld, colorWorldStates, {
        defaultTransitionFrames: themeTransitionFrames ?? Math.round(fps * 0.5),
        climaxPolarityShift,
      });
    }

    if (typeof theme === "string" && isColorWorldName(theme)) {
      return evaluateColorWorld(frame, theme, colorWorldStates, {
        defaultTransitionFrames: themeTransitionFrames ?? Math.round(fps * 0.5),
        climaxPolarityShift,
      });
    }

    let legacyPal: AtelierPalette;
    if (themeSegments && themeSegments.length > 0) {
      legacyPal = evaluateAtelierTheme(
        frame,
        themeSegments,
        themeTransitionFrames ?? Math.round(fps * 0.6)
      );
    } else if (typeof theme === "string") {
      legacyPal = ATELIER_PALETTES[theme] ?? ATELIER_PALETTES.obsidianWarm;
    } else {
      legacyPal = theme;
    }

    const baseWorld =
      legacyPal.appearance === "dark"
        ? COLOR_WORLDS.atelierObsidian
        : COLOR_WORLDS.galleryAlabaster;

    return {
      world: baseWorld,
      state: "establish",
      palette: legacyPal,
      hardwareSurface: baseWorld.hardwareSurface,
      veilOpacity: 0,
      veilColor: legacyPal.canvasBase,
      volumetricIntensity: 0.8,
      keyLightAngleDeg: -32,
      depthHazeColor: legacyPal.canvasDeep,
      volumetricRayColor: legacyPal.ambientKey,
      causticAccentColor: legacyPal.accent,
      polarityShiftProgress: 0,
    };
  }, [
    frame,
    fps,
    colorWorld,
    colorWorldStates,
    climaxPolarityShift,
    theme,
    themeSegments,
    themeTransitionFrames,
  ]);

  const resolvedTheme = resolvedWorld.palette;
  const usingColorWorld = Boolean(colorWorld || (typeof theme === "string" && isColorWorldName(theme)));
  const activeBackdropMode =
    backdropMode ?? (usingColorWorld ? resolvedWorld.world.defaultBackdropMode : "pools");

  const isDark = resolvedTheme.appearance === "dark";
  const resolvedVignette = vignetteStrength ?? (isDark ? 0.34 : 0.12);

  // Subtle choreographed light bloom envelope (peaks smoothly then settles)
  let pulseBoost = 0;
  if (lightPulses && lightPulses.length > 0) {
    for (const lp of lightPulses) {
      const dt = frame - lp.frame;
      if (dt >= 0 && dt <= lp.durationFrames) {
        const u = dt / Math.max(1, lp.durationFrames);
        const env = Math.sin(u * Math.PI) * Math.pow(1 - u * 0.55, 1.4);
        pulseBoost = Math.max(pulseBoost, env * lp.intensity);
      }
    }
  }

  const showVolumetric =
    volumetricLights !== undefined ? volumetricLights !== false : usingColorWorld;
  const volumetricProps: Omit<VolumetricLightStageProps, "zIndex"> =
    typeof volumetricLights === "object" && volumetricLights !== null ? volumetricLights : {};

  const defaultPools: LightPoolSpec[] = [
    {
      x: 0.28,
      y: 0.24,
      radiusPct: 62,
      color: resolvedTheme.ambientKey,
      opacity: isDark ? 0.22 : 0.18,
      driftAmpPct: 5.5,
      phase: 0.4,
    },
    {
      x: 0.76,
      y: 0.72,
      radiusPct: 58,
      color: resolvedTheme.ambientFill,
      opacity: isDark ? 0.18 : 0.14,
      driftAmpPct: 4.5,
      phase: 2.1,
    },
    {
      x: 0.52,
      y: 0.46,
      radiusPct: 46,
      color: resolvedTheme.accent,
      opacity: (isDark ? 0.1 : 0.08) + pulseBoost * 0.14,
      driftAmpPct: 3.0,
      phase: 4.2,
    },
  ];

  const activePools = lightPools ?? defaultPools;
  const gridColor = isDark ? "rgba(244, 243, 239, 1)" : "rgba(26, 26, 30, 1)";
  const progressPct = Math.min(
    100,
    Math.max(0, (frame / Math.max(1, (timing?.totalFrames ?? durationInFrames) - 1)) * 100)
  );

  const effectiveVolIntensity =
    (volumetricProps.intensity ?? resolvedWorld.volumetricIntensity) *
    (volumetricIntensity ?? 1);

  return (
    <ColorWorldContext.Provider value={resolvedWorld}>
      <AtelierThemeContext.Provider value={resolvedTheme}>
        <AbsoluteFill
          style={{
            background: `linear-gradient(158deg, ${resolvedTheme.canvasBase} 0%, ${resolvedTheme.canvasDeep} 100%)`,
            overflow: "hidden",
            ...style,
          }}
        >
          {/* Optional sculpted 3D silk/tubular wallpaper */}
          {activeBackdropMode !== "pools" ? (
            <SculptedSilkBackdrop theme={resolvedTheme} variant={activeBackdropMode} />
          ) : null}

          {/* Slowly breathing multi-lobe radial studio light pools (zero CSS blur cost) */}
          {activeBackdropMode === "pools" || pulseBoost > 0.01 ? (
            <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden", zIndex: 1 }}>
              {activePools.map((pool, idx) => {
                const drift = organicBreath(frame, fps, {
                  ampX: ((pool.driftAmpPct ?? 5) / 100) * width,
                  ampY: ((pool.driftAmpPct ?? 5) / 100) * height,
                  ampScale: 0.04,
                  speed: 0.65,
                  seed: (pool.phase ?? idx) * 1.37,
                });
                const alpha = Math.min(0.45, pool.opacity + (idx === 2 ? pulseBoost * 0.14 : 0));
                const sizePx = Math.max(width, height) * (pool.radiusPct / 100) * 1.4;
                return (
                  <div
                    key={idx}
                    style={{
                      position: "absolute",
                      left: `${pool.x * 100}%`,
                      top: `${pool.y * 100}%`,
                      width: sizePx,
                      height: sizePx,
                      marginLeft: -sizePx / 2,
                      marginTop: -sizePx / 2,
                      borderRadius: "50%",
                      background: `radial-gradient(circle, ${withAlpha(pool.color, alpha)} 0%, ${withAlpha(pool.color, alpha * 0.35)} 42%, transparent 72%)`,
                      transform: `translate3d(${drift.x.toFixed(1)}px, ${drift.y.toFixed(1)}px, 0) scale(${drift.scale.toFixed(4)})`,
                    }}
                  />
                );
              })}
            </AbsoluteFill>
          ) : null}

          {/* Deterministic 60fps Volumetric Studio God-Rays & Anisotropic Satin Caustics */}
          {showVolumetric ? (
            <VolumetricLightStage
              {...volumetricProps}
              intensity={effectiveVolIntensity}
              pulseEnergy={Math.max(pulseBoost, volumetricProps.pulseEnergy ?? 0)}
              zIndex={2}
            />
          ) : null}

          {/* Single ColorWorld 80-88% Tinted Pearl/Paper/Obsidian Veil (exact same hue!) */}
          {resolvedWorld.veilOpacity > 0.005 ? (
            <AbsoluteFill
              style={{
                pointerEvents: "none",
                zIndex: 3,
                background: `radial-gradient(ellipse 92% 88% at 50% 44%, ${withAlpha(
                  resolvedWorld.veilColor,
                  resolvedWorld.veilOpacity * 0.94
                )} 0%, ${withAlpha(resolvedWorld.veilColor, resolvedWorld.veilOpacity)} 100%)`,
              }}
            />
          ) : null}

          {/* Optional architectural micro-grid */}
          {backdropGrid === "dots" ? (
            <AbsoluteFill
              style={{
                pointerEvents: "none",
                zIndex: 4,
                opacity: gridOpacity,
                backgroundImage: `radial-gradient(${gridColor} 1.2px, transparent 1.2px)`,
                backgroundSize: "44px 44px",
              }}
            />
          ) : backdropGrid === "hairline" ? (
            <AbsoluteFill
              style={{
                pointerEvents: "none",
                zIndex: 4,
                opacity: gridOpacity,
                backgroundImage: `linear-gradient(to right, ${gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${gridColor} 1px, transparent 1px)`,
                backgroundSize: "88px 88px",
              }}
            />
          ) : backdropGrid === "radialReticle" ? (
            <svg
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 4,
                pointerEvents: "none",
                opacity: gridOpacity,
              }}
            >
              <circle cx={width / 2} cy={height / 2} r={Math.min(width, height) * 0.24} fill="none" stroke={gridColor} strokeWidth="1" />
              <circle cx={width / 2} cy={height / 2} r={Math.min(width, height) * 0.38} fill="none" stroke={gridColor} strokeWidth="1" strokeDasharray="4 8" />
              <line x1={width / 2} y1={0} x2={width / 2} y2={height} stroke={gridColor} strokeWidth="1" />
              <line x1={0} y1={height / 2} x2={width} y2={height / 2} stroke={gridColor} strokeWidth="1" />
            </svg>
          ) : null}

          {/* Main spatial stage */}
          <AbsoluteFill style={{ zIndex: 5 }}>{children}</AbsoluteFill>

          {/* Optical edge vignette */}
          {resolvedVignette > 0.005 ? (
            <AbsoluteFill
              style={{
                background: `radial-gradient(ellipse at center, transparent 56%, rgba(0, 0, 0, ${resolvedVignette.toFixed(3)}) 100%)`,
                pointerEvents: "none",
                zIndex: 12,
              }}
            />
          ) : null}

          {/* 12fps living organic film grain */}
          <CinemaGrain opacity={grainOpacity} stepFps={grainFps} zIndex={14} />

          {/* Opt-in whisper-thin progress hairline */}
          {showProgressHairline ? (
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                height: 2.5,
                backgroundColor: withAlpha(resolvedTheme.inkPrimary, 0.08),
                zIndex: 24,
                pointerEvents: "none",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${progressPct.toFixed(2)}%`,
                  backgroundColor: resolvedTheme.accent,
                }}
              />
            </div>
          ) : null}

          {/* Screen-space overlays strictly hoisted above vignette & grain */}
          {overlays ? (
            <AbsoluteFill style={{ zIndex: 30, pointerEvents: "none" }}>
              {overlays}
            </AbsoluteFill>
          ) : null}
        </AbsoluteFill>
      </AtelierThemeContext.Provider>
    </ColorWorldContext.Provider>
  );
};

import { createContext, useContext } from "react";
import { SILK_CURVES } from "./silkMotion";

export type AtelierThemeName =
  | "obsidianWarm"
  | "midnightSlate"
  | "alabasterClean"
  | "pastelLavender"
  | "satinCoral"
  | "pearlescentMint"
  | "graphiteSage";

export interface AtelierPalette {
  name: AtelierThemeName;
  appearance: "dark" | "light" | "pastel";
  /** Primary backdrop base (never raw #000000 or harsh #FFFFFF). */
  canvasBase: string;
  /** Deeper secondary gradient stop. */
  canvasDeep: string;
  /** Sculpted satin/silk ribbon palette [highlight, mid, deep]. */
  silkStops: [string, string, string];
  /** Primary soft studio ambient light pool hue. */
  ambientKey: string;
  /** Secondary counter-balance ambient pool hue. */
  ambientFill: string;
  /** Base translucent glass/matte card fill (rgba). */
  surface0: string;
  /** Elevated glass card fill (rgba). */
  surface1: string;
  /** Focused / hovered pill fill (rgba). */
  surface2: string;
  /** Top-left directional 1px specular glass rim highlight. */
  rimHighlight: string;
  /** Bottom-right rim fade. */
  rimShadow: string;
  /** 1px inner top-edge glass catchlight. */
  innerCatchlight: string;
  /** Primary ink color (soothing contrast ratio, zero glare halation). */
  inkPrimary: string;
  /** Secondary supporting ink. */
  inkSecondary: string;
  /** Muted metadata ink. */
  inkMuted: string;
  /** Signature accent color. */
  accent: string;
  /** Soft radial micro-glow tint (rgba). */
  accentGlow: string;
  /** Shadow color base for 3-tier soft ambient elevation. */
  shadowBase: string;
}

export const ATELIER_PALETTES: Record<AtelierThemeName, AtelierPalette> = {
  obsidianWarm: {
    name: "obsidianWarm",
    appearance: "dark",
    canvasBase: "#0A0B0F",
    canvasDeep: "#14151B",
    silkStops: ["#2B2624", "#1B191C", "#0D0E12"],
    ambientKey: "#E6C79C",
    ambientFill: "#5A6B8C",
    surface0: "rgba(22, 23, 30, 0.84)",
    surface1: "rgba(31, 33, 43, 0.88)",
    surface2: "rgba(44, 47, 60, 0.92)",
    rimHighlight: "rgba(255, 250, 240, 0.24)",
    rimShadow: "rgba(255, 250, 240, 0.04)",
    innerCatchlight: "rgba(255, 252, 246, 0.16)",
    inkPrimary: "#F4F3EF",
    inkSecondary: "#ABA8A0",
    inkMuted: "#6F6D66",
    accent: "#E5C185",
    accentGlow: "rgba(229, 193, 133, 0.22)",
    shadowBase: "rgba(0, 0, 0, 0.56)",
  },
  midnightSlate: {
    name: "midnightSlate",
    appearance: "dark",
    canvasBase: "#0B0E14",
    canvasDeep: "#131926",
    silkStops: ["#24344D", "#172033", "#0B0E14"],
    ambientKey: "#7EA6E0",
    ambientFill: "#A38BD4",
    surface0: "rgba(18, 24, 36, 0.84)",
    surface1: "rgba(26, 34, 50, 0.88)",
    surface2: "rgba(37, 48, 69, 0.92)",
    rimHighlight: "rgba(232, 242, 255, 0.24)",
    rimShadow: "rgba(200, 220, 255, 0.04)",
    innerCatchlight: "rgba(236, 244, 255, 0.16)",
    inkPrimary: "#F2F4F8",
    inkSecondary: "#9AA5B8",
    inkMuted: "#637086",
    accent: "#8AB4F8",
    accentGlow: "rgba(138, 180, 248, 0.24)",
    shadowBase: "rgba(3, 6, 14, 0.58)",
  },
  alabasterClean: {
    name: "alabasterClean",
    appearance: "light",
    canvasBase: "#FAF9F7",
    canvasDeep: "#EFECE6",
    silkStops: ["#FFFFFF", "#F4F1EA", "#E6E0D5"],
    ambientKey: "#F5C487",
    ambientFill: "#D9E2EC",
    surface0: "rgba(255, 255, 255, 0.86)",
    surface1: "rgba(255, 255, 255, 0.93)",
    surface2: "rgba(247, 245, 240, 0.96)",
    rimHighlight: "rgba(255, 255, 255, 0.95)",
    rimShadow: "rgba(26, 26, 30, 0.09)",
    innerCatchlight: "rgba(255, 255, 255, 0.88)",
    inkPrimary: "#1A1A1E",
    inkSecondary: "#5A5A62",
    inkMuted: "#8B8A92",
    accent: "#F59E0B",
    accentGlow: "rgba(245, 158, 11, 0.18)",
    shadowBase: "rgba(20, 18, 14, 0.12)",
  },
  pastelLavender: {
    name: "pastelLavender",
    appearance: "pastel",
    canvasBase: "#F7F1F8",
    canvasDeep: "#E8C6E3",
    silkStops: ["#FCEEF8", "#E8A6D6", "#C469AC"],
    ambientKey: "#E8A6D6",
    ambientFill: "#C469AC",
    surface0: "rgba(255, 255, 255, 0.82)",
    surface1: "rgba(255, 255, 255, 0.90)",
    surface2: "rgba(252, 245, 251, 0.95)",
    rimHighlight: "rgba(255, 255, 255, 0.88)",
    rimShadow: "rgba(196, 105, 172, 0.18)",
    innerCatchlight: "rgba(255, 255, 255, 0.84)",
    inkPrimary: "#1D1624",
    inkSecondary: "#5E4F69",
    inkMuted: "#8F7F9B",
    accent: "#C469AC",
    accentGlow: "rgba(196, 105, 172, 0.24)",
    shadowBase: "rgba(63, 14, 64, 0.16)",
  },
  satinCoral: {
    name: "satinCoral",
    appearance: "pastel",
    canvasBase: "#FFF4EE",
    canvasDeep: "#FFC4A6",
    silkStops: ["#FFF6F0", "#FFA87D", "#FF7E47"],
    ambientKey: "#FF7E47",
    ambientFill: "#FFA87D",
    surface0: "rgba(255, 250, 246, 0.78)",
    surface1: "rgba(255, 252, 250, 0.86)",
    surface2: "rgba(28, 28, 30, 0.92)",
    rimHighlight: "rgba(255, 255, 255, 0.86)",
    rimShadow: "rgba(255, 126, 71, 0.22)",
    innerCatchlight: "rgba(255, 255, 255, 0.82)",
    inkPrimary: "#1C1C1E",
    inkSecondary: "#614A40",
    inkMuted: "#96796C",
    accent: "#FF9F0A",
    accentGlow: "rgba(255, 159, 10, 0.26)",
    shadowBase: "rgba(120, 42, 12, 0.18)",
  },
  pearlescentMint: {
    name: "pearlescentMint",
    appearance: "pastel",
    canvasBase: "#F2F8F7",
    canvasDeep: "#CBEAE7",
    silkStops: ["#F7FCFB", "#A7DCD8", "#289695"],
    ambientKey: "#289695",
    ambientFill: "#A7DCD8",
    surface0: "rgba(255, 255, 255, 0.80)",
    surface1: "rgba(255, 255, 255, 0.90)",
    surface2: "rgba(242, 248, 247, 0.96)",
    rimHighlight: "rgba(255, 255, 255, 0.90)",
    rimShadow: "rgba(40, 150, 149, 0.18)",
    innerCatchlight: "rgba(255, 255, 255, 0.86)",
    inkPrimary: "#132122",
    inkSecondary: "#456163",
    inkMuted: "#769294",
    accent: "#007AFF",
    accentGlow: "rgba(0, 122, 255, 0.22)",
    shadowBase: "rgba(14, 62, 62, 0.15)",
  },
  graphiteSage: {
    name: "graphiteSage",
    appearance: "dark",
    canvasBase: "#0C100F",
    canvasDeep: "#141C19",
    silkStops: ["#23332D", "#16211D", "#0C100F"],
    ambientKey: "#9CC5A1",
    ambientFill: "#5C8374",
    surface0: "rgba(20, 27, 24, 0.84)",
    surface1: "rgba(28, 37, 33, 0.88)",
    surface2: "rgba(38, 50, 45, 0.92)",
    rimHighlight: "rgba(232, 246, 236, 0.22)",
    rimShadow: "rgba(156, 197, 161, 0.04)",
    innerCatchlight: "rgba(238, 248, 240, 0.15)",
    inkPrimary: "#F0EFE9",
    inkSecondary: "#A2AEA5",
    inkMuted: "#69776D",
    accent: "#9CC5A1",
    accentGlow: "rgba(156, 197, 161, 0.22)",
    shadowBase: "rgba(0, 0, 0, 0.56)",
  },
};

// ============================================================================
// PURE-TS PERCEPTUAL OKLAB & OKLCH COLOR MATH (ZERO DEPENDENCIES)
// ============================================================================

export interface RgbaColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  a: number; // 0..1
}

export interface OklchColor {
  /** Perceptual lightness [0..1]. */
  L: number;
  /** Perceptual chroma [0..~0.4]. */
  C: number;
  /** Hue angle in degrees [0..360). */
  H: number;
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  const v =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(255, v * 255)));
}

export function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToRgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

export function rgbToOklch(r: number, g: number, b: number): OklchColor {
  const [L, a, bl] = rgbToOklab(r, g, b);
  const C = Math.hypot(a, bl);
  const H = ((Math.atan2(bl, a) * 180) / Math.PI + 360) % 360;
  return { L, C, H };
}

export function oklchToRgb(L: number, C: number, H: number): [number, number, number] {
  const rad = (H * Math.PI) / 180;
  return oklabToRgb(L, Math.cos(rad) * C, Math.sin(rad) * C);
}

/** Shortest signed angular hue delta in degrees `[-180, +180]`. */
export function hueDeltaDeg(h1: number, h2: number): number {
  return ((h2 - h1 + 540) % 360) - 180;
}

/** Perceptual OKLab delta between two CSS hex/rgba color strings. */
export function colorOklabDelta(
  colorA: string,
  colorB: string
): { deltaL: number; deltaHueDeg: number; chromaA: number; chromaB: number } {
  const a = parseColorString(colorA);
  const b = parseColorString(colorB);
  const lchA = rgbToOklch(a.r, a.g, a.b);
  const lchB = rgbToOklch(b.r, b.g, b.b);
  const isNeutral = lchA.C < 0.006 || lchB.C < 0.006;
  return {
    deltaL: Math.abs(lchB.L - lchA.L),
    deltaHueDeg: isNeutral ? 0 : Math.abs(hueDeltaDeg(lchA.H, lchB.H)),
    chromaA: lchA.C,
    chromaB: lchB.C,
  };
}

export function parseColorString(color: string): RgbaColor {
  const s = color.trim();
  if (s.startsWith("#")) {
    const clean = s.slice(1);
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16);
      const g = parseInt(clean[1] + clean[1], 16);
      const b = parseInt(clean[2] + clean[2], 16);
      return { r: r || 0, g: g || 0, b: b || 0, a: 1 };
    }
    if (clean.length === 6 || clean.length === 8) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      const a = clean.length === 8 ? parseInt(clean.slice(6, 8), 16) / 255 : 1;
      return {
        r: Number.isNaN(r) ? 10 : r,
        g: Number.isNaN(g) ? 11 : g,
        b: Number.isNaN(b) ? 15 : b,
        a: Number.isNaN(a) ? 1 : a,
      };
    }
  }
  const match = s.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i
  );
  if (match) {
    return {
      r: Number(match[1]) || 0,
      g: Number(match[2]) || 0,
      b: Number(match[3]) || 0,
      a: match[4] !== undefined ? Number(match[4]) : 1,
    };
  }
  return { r: 10, g: 11, b: 15, a: 1 };
}

/**
 * Perceptually uniform OKLab hex interpolation — avoids muddy desaturated midpoints
 * when transitioning between warm obsidian, alabaster, and sculpted pastel themes.
 */
export function lerpColorOKLab(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  if (c <= 0.0001) return hexA;
  if (c >= 0.9999) return hexB;

  const a = parseColorString(hexA);
  const b = parseColorString(hexB);
  const [L1, a1, b1] = rgbToOklab(a.r, a.g, a.b);
  const [L2, a2, b2] = rgbToOklab(b.r, b.g, b.b);
  const [r, g, bl] = oklabToRgb(
    L1 + (L2 - L1) * c,
    a1 + (a2 - a1) * c,
    b1 + (b2 - b1) * c
  );
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${bl.toString(16).padStart(2, "0")}`;
}

/**
 * OKLab color + alpha interpolation returning `rgba(r, g, b, a)` for translucent glass surfaces.
 */
export function lerpRgbaOKLab(colorA: string, colorB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  if (c <= 0.0001) return colorA;
  if (c >= 0.9999) return colorB;

  const a = parseColorString(colorA);
  const b = parseColorString(colorB);
  const [L1, a1, b1] = rgbToOklab(a.r, a.g, a.b);
  const [L2, a2, b2] = rgbToOklab(b.r, b.g, b.b);
  const [r, g, bl] = oklabToRgb(
    L1 + (L2 - L1) * c,
    a1 + (a2 - a1) * c,
    b1 + (b2 - b1) * c
  );
  const alpha = a.a + (b.a - a.a) * c;
  return `rgba(${r}, ${g}, ${bl}, ${alpha.toFixed(3)})`;
}

/** Convert any hex/rgba string to `rgba(...)` with an explicit opacity multiplier. */
export function withAlpha(color: string, alpha: number): string {
  const p = parseColorString(color);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${Math.round(p.r)}, ${Math.round(p.g)}, ${Math.round(p.b)}, ${clamped.toFixed(3)})`;
}

export function lerpAtelierPalette(
  prev: AtelierPalette,
  curr: AtelierPalette,
  t: number
): AtelierPalette {
  const s = Math.max(0, Math.min(1, t));
  if (s <= 0.0001) return prev;
  if (s >= 0.9999) return curr;
  return {
    name: s < 0.5 ? prev.name : curr.name,
    appearance: s < 0.5 ? prev.appearance : curr.appearance,
    canvasBase: lerpColorOKLab(prev.canvasBase, curr.canvasBase, s),
    canvasDeep: lerpColorOKLab(prev.canvasDeep, curr.canvasDeep, s),
    silkStops: [
      lerpColorOKLab(prev.silkStops[0], curr.silkStops[0], s),
      lerpColorOKLab(prev.silkStops[1], curr.silkStops[1], s),
      lerpColorOKLab(prev.silkStops[2], curr.silkStops[2], s),
    ],
    ambientKey: lerpColorOKLab(prev.ambientKey, curr.ambientKey, s),
    ambientFill: lerpColorOKLab(prev.ambientFill, curr.ambientFill, s),
    surface0: lerpRgbaOKLab(prev.surface0, curr.surface0, s),
    surface1: lerpRgbaOKLab(prev.surface1, curr.surface1, s),
    surface2: lerpRgbaOKLab(prev.surface2, curr.surface2, s),
    rimHighlight: lerpRgbaOKLab(prev.rimHighlight, curr.rimHighlight, s),
    rimShadow: lerpRgbaOKLab(prev.rimShadow, curr.rimShadow, s),
    innerCatchlight: lerpRgbaOKLab(prev.innerCatchlight, curr.innerCatchlight, s),
    inkPrimary: lerpColorOKLab(prev.inkPrimary, curr.inkPrimary, s),
    inkSecondary: lerpColorOKLab(prev.inkSecondary, curr.inkSecondary, s),
    inkMuted: lerpColorOKLab(prev.inkMuted, curr.inkMuted, s),
    accent: lerpColorOKLab(prev.accent, curr.accent, s),
    accentGlow: lerpRgbaOKLab(prev.accentGlow, curr.accentGlow, s),
    shadowBase: lerpRgbaOKLab(prev.shadowBase, curr.shadowBase, s),
  };
}

export interface AtelierThemeSegment {
  startFrame: number;
  theme: AtelierThemeName;
}

/**
 * Smoothly interpolates ALL AtelierPalette tokens across scene theme segments
 * using perceptual OKLab math and `velvetInOut` easing (no abrupt light/dark snaps).
 */
export function evaluateAtelierTheme(
  frame: number,
  segments: AtelierThemeSegment[],
  transitionFrames = 36
): AtelierPalette {
  if (!segments || segments.length === 0) {
    return ATELIER_PALETTES.obsidianWarm;
  }

  const sorted = [...segments].sort((a, b) => a.startFrame - b.startFrame);
  let activeIdx = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (frame >= sorted[i].startFrame) activeIdx = i;
    else break;
  }

  const curr = ATELIER_PALETTES[sorted[activeIdx].theme] ?? ATELIER_PALETTES.obsidianWarm;
  if (activeIdx === 0) return curr;

  const prev = ATELIER_PALETTES[sorted[activeIdx - 1].theme] ?? ATELIER_PALETTES.obsidianWarm;
  const elapsed = frame - sorted[activeIdx].startFrame;
  const rawT = Math.max(0, Math.min(1, elapsed / Math.max(1, transitionFrames)));
  if (rawT >= 1) return curr;

  return lerpAtelierPalette(prev, curr, SILK_CURVES.velvetInOut(rawT));
}

// ============================================================================
// SINGLE COHESIVE COLORWORLD LAW (±18° HUE LOCK, ±0.14 OKLAB ΔL, 80-88% VEIL)
// ============================================================================

export type ColorWorldName =
  | "atelierObsidian"
  | "silkPearlIndigo"
  | "warmSatinStudio"
  | "coastalPearlMint"
  | "galleryAlabaster";

export type ColorWorldStateName = "establish" | "focus" | "climax";

export interface ColorWorldLightingState {
  state: ColorWorldStateName;
  /** Cohesive palette strictly within ±18° hue and ±0.14 OKLab ΔL of the world anchor. */
  palette: AtelierPalette;
  /** 0..0.88 translucent veil opacity of the EXACT same backdrop hue ("focus" sits at 0.80..0.88). */
  veilOpacity: number;
  /** Tinted pearl/paper/obsidian veil color matching the exact world hue (zero sky inversion). */
  veilColor: string;
  /** Volumetric studio god-ray & caustic intensity multiplier. */
  volumetricIntensity: number;
  /** Directional studio keylight angle in degrees (negative = upper-left key, positive = upper-right). */
  keyLightAngleDeg: number;
  /** Atmospheric depth haze tint for distant negative-Z spatial planes. */
  depthHazeColor: string;
}

export interface ColorWorld {
  name: ColorWorldName;
  label: string;
  appearance: "dark" | "light";
  /** Anchor OKLCH hue in degrees (all states strictly locked within ±18°). */
  anchorHueDeg: number;
  /** Anchor OKLab lightness L (all states strictly locked within ±0.14 ΔL). */
  anchorLightness: number;
  /** Recommended sculpted backdrop mode for this world. */
  defaultBackdropMode: "pools" | "tubes" | "waves" | "alabaster" | "obsidian";
  /** Three cohesive lighting/veil states within ONE continuous world. */
  states: Record<ColorWorldStateName, ColorWorldLightingState>;
  /**
   * High-contrast floating hardware object palette (e.g., anodized obsidian glass slab
   * floating inside a luminous pearl world — contrast lives on OBJECTS, never sky flicker!).
   */
  hardwareSurface: AtelierPalette;
  /** Target palette for the single optional motivated climax polarity shift (>= 42f crossfade). */
  climaxShiftTarget: AtelierPalette;
  /** Volumetric studio light ray color. */
  volumetricRayColor: string;
  /** Anisotropic satin caustic ribbon accent color. */
  causticAccentColor: string;
}

const OBSIDIAN_HARDWARE_BASE: AtelierPalette = {
  name: "midnightSlate",
  appearance: "dark",
  canvasBase: "#0C0F18",
  canvasDeep: "#151A28",
  silkStops: ["#283048", "#171C2B", "#0C0F18"],
  ambientKey: "#E8C99B",
  ambientFill: "#7E8DF2",
  surface0: "rgba(15, 18, 28, 0.90)",
  surface1: "rgba(23, 27, 42, 0.94)",
  surface2: "rgba(33, 39, 58, 0.96)",
  rimHighlight: "rgba(244, 240, 232, 0.34)",
  rimShadow: "rgba(126, 141, 242, 0.08)",
  innerCatchlight: "rgba(255, 250, 242, 0.20)",
  inkPrimary: "#F5F4F0",
  inkSecondary: "#A8AFC2",
  inkMuted: "#6F778D",
  accent: "#E8C99B",
  accentGlow: "rgba(232, 201, 155, 0.24)",
  shadowBase: "rgba(3, 5, 12, 0.62)",
};

export const COLOR_WORLDS: Record<ColorWorldName, ColorWorld> = {
  atelierObsidian: {
    name: "atelierObsidian",
    label: "Atelier Obsidian (Apple-Pro Studio)",
    appearance: "dark",
    anchorHueDeg: 264,
    anchorLightness: 0.2,
    defaultBackdropMode: "tubes",
    volumetricRayColor: "#F0D4A8",
    causticAccentColor: "#8C9BFF",
    hardwareSurface: {
      ...OBSIDIAN_HARDWARE_BASE,
      surface0: "rgba(18, 22, 34, 0.90)",
      surface1: "rgba(27, 32, 49, 0.94)",
      surface2: "rgba(38, 45, 68, 0.96)",
      accent: "#E8C99B",
      accentGlow: "rgba(232, 201, 155, 0.26)",
    },
    climaxShiftTarget: {
      ...ATELIER_PALETTES.alabasterClean,
      canvasBase: "#EEF0F8",
      canvasDeep: "#DDE1F0",
      silkStops: ["#FAFBFD", "#D7DCF2", "#B6BFE6"],
      ambientKey: "#E8C99B",
      ambientFill: "#8C9BFF",
      accent: "#5A65EA",
    },
    states: {
      establish: {
        state: "establish",
        palette: {
          name: "midnightSlate",
          appearance: "dark",
          canvasBase: "#0B0D14",
          canvasDeep: "#141826",
          silkStops: ["#293149", "#181E2E", "#0C0F18"],
          ambientKey: "#E8C99B",
          ambientFill: "#7384E8",
          surface0: "rgba(18, 22, 34, 0.84)",
          surface1: "rgba(26, 31, 48, 0.90)",
          surface2: "rgba(37, 44, 66, 0.94)",
          rimHighlight: "rgba(255, 248, 236, 0.30)",
          rimShadow: "rgba(130, 148, 240, 0.08)",
          innerCatchlight: "rgba(255, 250, 240, 0.18)",
          inkPrimary: "#F5F4F0",
          inkSecondary: "#A7AEBF",
          inkMuted: "#6F778D",
          accent: "#E8C99B",
          accentGlow: "rgba(232, 201, 155, 0.24)",
          shadowBase: "rgba(2, 4, 12, 0.62)",
        },
        veilOpacity: 0,
        veilColor: "#0E111B",
        volumetricIntensity: 0.92,
        keyLightAngleDeg: -32,
        depthHazeColor: "#131726",
      },
      focus: {
        state: "focus",
        palette: {
          name: "midnightSlate",
          appearance: "dark",
          canvasBase: "#0F121D",
          canvasDeep: "#171C2B",
          silkStops: ["#252D42", "#171C2B", "#0E111B"],
          ambientKey: "#E2C397",
          ambientFill: "#6D7CD8",
          surface0: "rgba(21, 25, 38, 0.88)",
          surface1: "rgba(30, 35, 53, 0.93)",
          surface2: "rgba(42, 49, 72, 0.96)",
          rimHighlight: "rgba(255, 248, 236, 0.34)",
          rimShadow: "rgba(130, 148, 240, 0.10)",
          innerCatchlight: "rgba(255, 250, 240, 0.22)",
          inkPrimary: "#F7F6F2",
          inkSecondary: "#B0B7C8",
          inkMuted: "#767F95",
          accent: "#E8C99B",
          accentGlow: "rgba(232, 201, 155, 0.22)",
          shadowBase: "rgba(2, 4, 12, 0.64)",
        },
        veilOpacity: 0.84,
        veilColor: "#101420",
        volumetricIntensity: 0.36,
        keyLightAngleDeg: -26,
        depthHazeColor: "#151A2A",
      },
      climax: {
        state: "climax",
        palette: {
          name: "midnightSlate",
          appearance: "dark",
          canvasBase: "#121626",
          canvasDeep: "#1D243C",
          silkStops: ["#364166", "#212945", "#111524"],
          ambientKey: "#F2D5A7",
          ambientFill: "#8998FA",
          surface0: "rgba(20, 25, 42, 0.86)",
          surface1: "rgba(29, 36, 58, 0.92)",
          surface2: "rgba(41, 50, 79, 0.95)",
          rimHighlight: "rgba(255, 250, 238, 0.40)",
          rimShadow: "rgba(145, 160, 255, 0.14)",
          innerCatchlight: "rgba(255, 252, 245, 0.25)",
          inkPrimary: "#FAF9F5",
          inkSecondary: "#BAC2D6",
          inkMuted: "#818BA3",
          accent: "#F2D29B",
          accentGlow: "rgba(242, 210, 155, 0.32)",
          shadowBase: "rgba(4, 6, 16, 0.60)",
        },
        veilOpacity: 0.08,
        veilColor: "#14192B",
        volumetricIntensity: 1.18,
        keyLightAngleDeg: -22,
        depthHazeColor: "#1B2238",
      },
    },
  },

  silkPearlIndigo: {
    name: "silkPearlIndigo",
    label: "Silk Pearl Indigo (Luminous Atelier)",
    appearance: "light",
    anchorHueDeg: 284,
    anchorLightness: 0.92,
    defaultBackdropMode: "tubes",
    volumetricRayColor: "#FFFFFF",
    causticAccentColor: "#7F86F8",
    hardwareSurface: {
      ...OBSIDIAN_HARDWARE_BASE,
      surface0: "rgba(16, 18, 30, 0.92)",
      surface1: "rgba(24, 27, 44, 0.95)",
      surface2: "rgba(35, 39, 62, 0.97)",
      rimHighlight: "rgba(232, 236, 255, 0.36)",
      accent: "#8890FF",
      accentGlow: "rgba(136, 144, 255, 0.28)",
    },
    climaxShiftTarget: {
      ...OBSIDIAN_HARDWARE_BASE,
      canvasBase: "#0C0E1A",
      canvasDeep: "#161B30",
      silkStops: ["#2E3560", "#1B203B", "#0C0E1A"],
      accent: "#8C93FF",
    },
    states: {
      establish: {
        state: "establish",
        palette: {
          name: "pastelLavender",
          appearance: "pastel",
          canvasBase: "#F2F1FA",
          canvasDeep: "#DFDEF6",
          silkStops: ["#FAF9FF", "#C3BFF5", "#7B82F2"],
          ambientKey: "#9BA3FF",
          ambientFill: "#E0C9FF",
          surface0: "rgba(255, 255, 255, 0.80)",
          surface1: "rgba(255, 255, 255, 0.90)",
          surface2: "rgba(249, 248, 255, 0.96)",
          rimHighlight: "rgba(255, 255, 255, 0.95)",
          rimShadow: "rgba(110, 118, 236, 0.22)",
          innerCatchlight: "rgba(255, 255, 255, 0.90)",
          inkPrimary: "#151624",
          inkSecondary: "#4F5068",
          inkMuted: "#7E8099",
          accent: "#5B61F4",
          accentGlow: "rgba(91, 97, 244, 0.22)",
          shadowBase: "rgba(36, 35, 84, 0.16)",
        },
        veilOpacity: 0,
        veilColor: "#F3F2FA",
        volumetricIntensity: 0.86,
        keyLightAngleDeg: -30,
        depthHazeColor: "#EAE9F9",
      },
      focus: {
        state: "focus",
        palette: {
          name: "pastelLavender",
          appearance: "light",
          canvasBase: "#F5F4FB",
          canvasDeep: "#E8E7F8",
          silkStops: ["#FDFCFF", "#D5D3F8", "#9EA3F5"],
          ambientKey: "#AEB4FF",
          ambientFill: "#E7D9FF",
          surface0: "rgba(255, 255, 255, 0.86)",
          surface1: "rgba(255, 255, 255, 0.94)",
          surface2: "rgba(251, 250, 255, 0.97)",
          rimHighlight: "rgba(255, 255, 255, 0.97)",
          rimShadow: "rgba(110, 118, 236, 0.16)",
          innerCatchlight: "rgba(255, 255, 255, 0.92)",
          inkPrimary: "#141522",
          inkSecondary: "#4B4C63",
          inkMuted: "#7B7D96",
          accent: "#555BF0",
          accentGlow: "rgba(85, 91, 240, 0.18)",
          shadowBase: "rgba(34, 34, 80, 0.14)",
        },
        veilOpacity: 0.84,
        veilColor: "#F5F4FC",
        volumetricIntensity: 0.34,
        keyLightAngleDeg: -24,
        depthHazeColor: "#F1F0FA",
      },
      climax: {
        state: "climax",
        palette: {
          name: "pastelLavender",
          appearance: "pastel",
          canvasBase: "#ECEAF9",
          canvasDeep: "#D1D0F4",
          silkStops: ["#FFFFFF", "#B1ACF5", "#656DF0"],
          ambientKey: "#8790FF",
          ambientFill: "#D5B8FF",
          surface0: "rgba(255, 255, 255, 0.82)",
          surface1: "rgba(255, 255, 255, 0.92)",
          surface2: "rgba(250, 249, 255, 0.97)",
          rimHighlight: "rgba(255, 255, 255, 0.98)",
          rimShadow: "rgba(96, 104, 240, 0.28)",
          innerCatchlight: "rgba(255, 255, 255, 0.94)",
          inkPrimary: "#131422",
          inkSecondary: "#494A64",
          inkMuted: "#767894",
          accent: "#4F56F2",
          accentGlow: "rgba(79, 86, 242, 0.28)",
          shadowBase: "rgba(34, 32, 88, 0.18)",
        },
        veilOpacity: 0.06,
        veilColor: "#EEEBF9",
        volumetricIntensity: 1.15,
        keyLightAngleDeg: -20,
        depthHazeColor: "#E2E0F7",
      },
    },
  },

  warmSatinStudio: {
    name: "warmSatinStudio",
    label: "Warm Satin Studio (Champagne Peach)",
    appearance: "light",
    anchorHueDeg: 50,
    anchorLightness: 0.92,
    defaultBackdropMode: "waves",
    volumetricRayColor: "#FFF6EA",
    causticAccentColor: "#F09B71",
    hardwareSurface: {
      ...OBSIDIAN_HARDWARE_BASE,
      name: "obsidianWarm",
      surface0: "rgba(24, 20, 19, 0.92)",
      surface1: "rgba(34, 28, 26, 0.95)",
      surface2: "rgba(46, 39, 36, 0.97)",
      rimHighlight: "rgba(255, 244, 232, 0.34)",
      accent: "#F4A276",
      accentGlow: "rgba(244, 162, 118, 0.26)",
    },
    climaxShiftTarget: {
      ...ATELIER_PALETTES.obsidianWarm,
      canvasBase: "#120F0E",
      canvasDeep: "#1E1816",
      silkStops: ["#3B2B25", "#241B18", "#120F0E"],
      accent: "#F4A276",
    },
    states: {
      establish: {
        state: "establish",
        palette: {
          name: "satinCoral",
          appearance: "pastel",
          canvasBase: "#FAF3EE",
          canvasDeep: "#F0DACD",
          silkStops: ["#FFF9F5", "#F3BEA4", "#E28B6B"],
          ambientKey: "#F5B88E",
          ambientFill: "#E8C6B8",
          surface0: "rgba(255, 251, 248, 0.80)",
          surface1: "rgba(255, 253, 251, 0.90)",
          surface2: "rgba(255, 249, 244, 0.96)",
          rimHighlight: "rgba(255, 255, 255, 0.94)",
          rimShadow: "rgba(217, 107, 67, 0.20)",
          innerCatchlight: "rgba(255, 255, 255, 0.88)",
          inkPrimary: "#1D1816",
          inkSecondary: "#5E4C44",
          inkMuted: "#8F796F",
          accent: "#D96B43",
          accentGlow: "rgba(217, 107, 67, 0.22)",
          shadowBase: "rgba(96, 44, 20, 0.16)",
        },
        veilOpacity: 0,
        veilColor: "#FBF5F0",
        volumetricIntensity: 0.86,
        keyLightAngleDeg: -34,
        depthHazeColor: "#F5E7DF",
      },
      focus: {
        state: "focus",
        palette: {
          name: "satinCoral",
          appearance: "light",
          canvasBase: "#FCF7F3",
          canvasDeep: "#F4E6DD",
          silkStops: ["#FFFDFB", "#F6D5C4", "#EAAB92"],
          ambientKey: "#F7C9AA",
          ambientFill: "#F0D7CC",
          surface0: "rgba(255, 253, 251, 0.86)",
          surface1: "rgba(255, 254, 253, 0.94)",
          surface2: "rgba(255, 251, 248, 0.97)",
          rimHighlight: "rgba(255, 255, 255, 0.96)",
          rimShadow: "rgba(217, 107, 67, 0.14)",
          innerCatchlight: "rgba(255, 255, 255, 0.90)",
          inkPrimary: "#1B1614",
          inkSecondary: "#5A4941",
          inkMuted: "#8A756B",
          accent: "#D4643C",
          accentGlow: "rgba(212, 100, 60, 0.18)",
          shadowBase: "rgba(90, 42, 18, 0.13)",
        },
        veilOpacity: 0.85,
        veilColor: "#FCF6F2",
        volumetricIntensity: 0.32,
        keyLightAngleDeg: -28,
        depthHazeColor: "#F9EFE8",
      },
      climax: {
        state: "climax",
        palette: {
          name: "satinCoral",
          appearance: "pastel",
          canvasBase: "#F7ECE4",
          canvasDeep: "#E8CBB9",
          silkStops: ["#FFFDFB", "#EEA888", "#D97452"],
          ambientKey: "#F4A476",
          ambientFill: "#E6B7A5",
          surface0: "rgba(255, 251, 248, 0.82)",
          surface1: "rgba(255, 253, 251, 0.92)",
          surface2: "rgba(255, 249, 244, 0.96)",
          rimHighlight: "rgba(255, 255, 255, 0.97)",
          rimShadow: "rgba(217, 107, 67, 0.26)",
          innerCatchlight: "rgba(255, 255, 255, 0.92)",
          inkPrimary: "#1B1513",
          inkSecondary: "#5A473E",
          inkMuted: "#887268",
          accent: "#D45F36",
          accentGlow: "rgba(212, 95, 54, 0.28)",
          shadowBase: "rgba(104, 42, 16, 0.18)",
        },
        veilOpacity: 0.06,
        veilColor: "#F8EEE7",
        volumetricIntensity: 1.15,
        keyLightAngleDeg: -22,
        depthHazeColor: "#EFDBD0",
      },
    },
  },

  coastalPearlMint: {
    name: "coastalPearlMint",
    label: "Coastal Pearl Mint (Glass Horizon)",
    appearance: "light",
    anchorHueDeg: 187,
    anchorLightness: 0.93,
    defaultBackdropMode: "waves",
    volumetricRayColor: "#F4FFFD",
    causticAccentColor: "#4AB8B4",
    hardwareSurface: {
      ...OBSIDIAN_HARDWARE_BASE,
      name: "graphiteSage",
      surface0: "rgba(14, 24, 25, 0.92)",
      surface1: "rgba(21, 35, 37, 0.95)",
      surface2: "rgba(30, 48, 51, 0.97)",
      rimHighlight: "rgba(220, 252, 248, 0.34)",
      accent: "#5EEAD4",
      accentGlow: "rgba(94, 234, 212, 0.26)",
    },
    climaxShiftTarget: {
      ...ATELIER_PALETTES.graphiteSage,
      canvasBase: "#0B1314",
      canvasDeep: "#122123",
      silkStops: ["#213B3D", "#15282A", "#0B1314"],
      accent: "#5EEAD4",
    },
    states: {
      establish: {
        state: "establish",
        palette: {
          name: "pearlescentMint",
          appearance: "pastel",
          canvasBase: "#EFF8F7",
          canvasDeep: "#D0EAE7",
          silkStops: ["#F8FDFC", "#9BD9D4", "#339A98"],
          ambientKey: "#79CFC9",
          ambientFill: "#B8E5E2",
          surface0: "rgba(255, 255, 255, 0.80)",
          surface1: "rgba(255, 255, 255, 0.90)",
          surface2: "rgba(244, 251, 250, 0.96)",
          rimHighlight: "rgba(255, 255, 255, 0.94)",
          rimShadow: "rgba(32, 138, 138, 0.18)",
          innerCatchlight: "rgba(255, 255, 255, 0.90)",
          inkPrimary: "#112021",
          inkSecondary: "#436062",
          inkMuted: "#739193",
          accent: "#0D8A8C",
          accentGlow: "rgba(13, 138, 140, 0.22)",
          shadowBase: "rgba(14, 58, 60, 0.15)",
        },
        veilOpacity: 0,
        veilColor: "#F1F9F8",
        volumetricIntensity: 0.84,
        keyLightAngleDeg: -28,
        depthHazeColor: "#E0F2F0",
      },
      focus: {
        state: "focus",
        palette: {
          name: "pearlescentMint",
          appearance: "light",
          canvasBase: "#F4FAF9",
          canvasDeep: "#E1F2F0",
          silkStops: ["#FAFEFD", "#BBE5E2", "#69BAB7"],
          ambientKey: "#9ADCD7",
          ambientFill: "#CDECE9",
          surface0: "rgba(255, 255, 255, 0.86)",
          surface1: "rgba(255, 255, 255, 0.94)",
          surface2: "rgba(248, 253, 252, 0.97)",
          rimHighlight: "rgba(255, 255, 255, 0.96)",
          rimShadow: "rgba(32, 138, 138, 0.14)",
          innerCatchlight: "rgba(255, 255, 255, 0.92)",
          inkPrimary: "#101E1F",
          inkSecondary: "#415C5E",
          inkMuted: "#708D8F",
          accent: "#0B8285",
          accentGlow: "rgba(11, 130, 133, 0.18)",
          shadowBase: "rgba(12, 54, 56, 0.12)",
        },
        veilOpacity: 0.84,
        veilColor: "#F3FAF9",
        volumetricIntensity: 0.32,
        keyLightAngleDeg: -24,
        depthHazeColor: "#ECF7F6",
      },
      climax: {
        state: "climax",
        palette: {
          name: "pearlescentMint",
          appearance: "pastel",
          canvasBase: "#E7F5F3",
          canvasDeep: "#BEE3DF",
          silkStops: ["#FFFFFF", "#81CEC8", "#238887"],
          ambientKey: "#5EC5BE",
          ambientFill: "#9FDCD8",
          surface0: "rgba(255, 255, 255, 0.82)",
          surface1: "rgba(255, 255, 255, 0.92)",
          surface2: "rgba(244, 251, 250, 0.96)",
          rimHighlight: "rgba(255, 255, 255, 0.98)",
          rimShadow: "rgba(26, 132, 132, 0.24)",
          innerCatchlight: "rgba(255, 255, 255, 0.94)",
          inkPrimary: "#0E1D1E",
          inkSecondary: "#3D5A5C",
          inkMuted: "#6B898B",
          accent: "#097D80",
          accentGlow: "rgba(9, 125, 128, 0.28)",
          shadowBase: "rgba(12, 58, 60, 0.17)",
        },
        veilOpacity: 0.06,
        veilColor: "#EBF7F5",
        volumetricIntensity: 1.14,
        keyLightAngleDeg: -20,
        depthHazeColor: "#D4ECE9",
      },
    },
  },

  galleryAlabaster: {
    name: "galleryAlabaster",
    label: "Gallery Alabaster (Apple Park Daylight)",
    appearance: "light",
    anchorHueDeg: 83,
    anchorLightness: 0.94,
    defaultBackdropMode: "alabaster",
    volumetricRayColor: "#FFFDF7",
    causticAccentColor: "#E6BC77",
    hardwareSurface: {
      ...OBSIDIAN_HARDWARE_BASE,
      name: "obsidianWarm",
      surface0: "rgba(20, 20, 23, 0.92)",
      surface1: "rgba(30, 30, 35, 0.95)",
      surface2: "rgba(42, 42, 48, 0.97)",
      rimHighlight: "rgba(255, 252, 245, 0.36)",
      accent: "#F59E0B",
      accentGlow: "rgba(245, 158, 11, 0.26)",
    },
    climaxShiftTarget: {
      ...ATELIER_PALETTES.obsidianWarm,
      canvasBase: "#0F0F12",
      canvasDeep: "#1B1A1F",
      silkStops: ["#33302D", "#201E1D", "#0F0F12"],
      accent: "#F59E0B",
    },
    states: {
      establish: {
        state: "establish",
        palette: {
          name: "alabasterClean",
          appearance: "light",
          canvasBase: "#F9F7F3",
          canvasDeep: "#ECE7DE",
          silkStops: ["#FFFFFF", "#F2EEE5", "#DFD8CA"],
          ambientKey: "#F2C98A",
          ambientFill: "#D5DFEA",
          surface0: "rgba(255, 255, 255, 0.84)",
          surface1: "rgba(255, 255, 255, 0.92)",
          surface2: "rgba(250, 248, 243, 0.96)",
          rimHighlight: "rgba(255, 255, 255, 0.96)",
          rimShadow: "rgba(26, 24, 20, 0.10)",
          innerCatchlight: "rgba(255, 255, 255, 0.90)",
          inkPrimary: "#18181B",
          inkSecondary: "#56555E",
          inkMuted: "#86858E",
          accent: "#D97706",
          accentGlow: "rgba(217, 119, 6, 0.18)",
          shadowBase: "rgba(22, 20, 16, 0.12)",
        },
        veilOpacity: 0,
        veilColor: "#FAF8F4",
        volumetricIntensity: 0.82,
        keyLightAngleDeg: -32,
        depthHazeColor: "#F2EFE9",
      },
      focus: {
        state: "focus",
        palette: {
          name: "alabasterClean",
          appearance: "light",
          canvasBase: "#FBF9F6",
          canvasDeep: "#F3EFE8",
          silkStops: ["#FFFFFF", "#F6F3EC", "#E8E3D9"],
          ambientKey: "#F5D7A6",
          ambientFill: "#E0E7EF",
          surface0: "rgba(255, 255, 255, 0.88)",
          surface1: "rgba(255, 255, 255, 0.95)",
          surface2: "rgba(252, 250, 246, 0.98)",
          rimHighlight: "rgba(255, 255, 255, 0.98)",
          rimShadow: "rgba(26, 24, 20, 0.08)",
          innerCatchlight: "rgba(255, 255, 255, 0.94)",
          inkPrimary: "#161619",
          inkSecondary: "#52515A",
          inkMuted: "#82818A",
          accent: "#C96D06",
          accentGlow: "rgba(201, 109, 6, 0.15)",
          shadowBase: "rgba(20, 18, 14, 0.10)",
        },
        veilOpacity: 0.86,
        veilColor: "#FBF9F5",
        volumetricIntensity: 0.3,
        keyLightAngleDeg: -26,
        depthHazeColor: "#F7F5F0",
      },
      climax: {
        state: "climax",
        palette: {
          name: "alabasterClean",
          appearance: "light",
          canvasBase: "#F5F2EB",
          canvasDeep: "#E3DBCD",
          silkStops: ["#FFFFFF", "#EAE3D6", "#D2C8B6"],
          ambientKey: "#F0BA6E",
          ambientFill: "#CAD6E6",
          surface0: "rgba(255, 255, 255, 0.86)",
          surface1: "rgba(255, 255, 255, 0.94)",
          surface2: "rgba(250, 247, 241, 0.97)",
          rimHighlight: "rgba(255, 255, 255, 0.98)",
          rimShadow: "rgba(26, 24, 20, 0.13)",
          innerCatchlight: "rgba(255, 255, 255, 0.94)",
          inkPrimary: "#151518",
          inkSecondary: "#4E4D56",
          inkMuted: "#7E7D86",
          accent: "#D97706",
          accentGlow: "rgba(217, 119, 6, 0.24)",
          shadowBase: "rgba(24, 20, 14, 0.14)",
        },
        veilOpacity: 0.05,
        veilColor: "#F6F3EC",
        volumetricIntensity: 1.12,
        keyLightAngleDeg: -22,
        depthHazeColor: "#EBE6DC",
      },
    },
  },
};

export interface ColorWorldValidation {
  valid: boolean;
  maxHueDriftDeg: number;
  maxLightnessDelta: number;
  violations: string[];
}

/**
 * Verifies a ColorWorld adheres strictly to the Single ColorWorld Law:
 * - Background hue drift across establish / focus / climax <= 18°
 * - OKLab ΔL across states <= 0.14
 * - Focus veil sits inside [0.80, 0.88]
 */
export function validateColorWorld(world: ColorWorld): ColorWorldValidation {
  const states: ColorWorldStateName[] = ["establish", "focus", "climax"];
  const baseEstablish = world.states.establish.palette.canvasBase;
  let maxHueDriftDeg = 0;
  let maxLightnessDelta = 0;
  const violations: string[] = [];

  for (const st of states) {
    const s = world.states[st];
    for (const col of [s.palette.canvasBase, s.palette.canvasDeep, s.veilColor]) {
      const d = colorOklabDelta(baseEstablish, col);
      maxHueDriftDeg = Math.max(maxHueDriftDeg, d.deltaHueDeg);
      maxLightnessDelta = Math.max(maxLightnessDelta, d.deltaL);
      if (d.deltaHueDeg > 18.01) {
        violations.push(`${world.name}.${st} hue drift ${d.deltaHueDeg.toFixed(1)}° > 18°`);
      }
      if (d.deltaL > 0.1401) {
        violations.push(`${world.name}.${st} OKLab ΔL ${d.deltaL.toFixed(3)} > 0.14`);
      }
    }
  }

  const focusVeil = world.states.focus.veilOpacity;
  if (focusVeil < 0.8 || focusVeil > 0.88) {
    violations.push(`${world.name}.focus veilOpacity ${focusVeil.toFixed(2)} outside [0.80, 0.88]`);
  }

  return {
    valid: violations.length === 0,
    maxHueDriftDeg: Number(maxHueDriftDeg.toFixed(2)),
    maxLightnessDelta: Number(maxLightnessDelta.toFixed(4)),
    violations,
  };
}

export interface ColorWorldStateSegment {
  startFrame: number;
  state: ColorWorldStateName;
  /** Optional smooth transition frames into this state (default 28f at 60fps). */
  transitionFrames?: number;
}

/**
 * Max ONE optional motivated polarity shift during a reel's climax.
 * Strictly enforces `durationFrames >= 42` for a slow, motivated lighting crossfade
 * (never an abrupt flashbang!).
 */
export interface ClimaxPolarityShiftConfig {
  startFrame: number;
  /** Crossfade length in frames (strictly clamped to >= 42 frames). */
  durationFrames?: number;
  /** Optional hold duration at shifted polarity before returning (omit to stay shifted). */
  holdFrames?: number;
  /** Smooth return crossfade length in frames (also >= 42 frames when `holdFrames` is set). */
  returnFrames?: number;
  /** Optional custom target palette (defaults to `world.climaxShiftTarget`). */
  target?: AtelierPalette;
}

export interface ResolvedColorWorld {
  world: ColorWorld;
  state: ColorWorldStateName;
  palette: AtelierPalette;
  hardwareSurface: AtelierPalette;
  veilOpacity: number;
  veilColor: string;
  volumetricIntensity: number;
  keyLightAngleDeg: number;
  depthHazeColor: string;
  volumetricRayColor: string;
  causticAccentColor: string;
  polarityShiftProgress: number;
}

export function isColorWorldName(v: string): v is ColorWorldName {
  return v in COLOR_WORLDS;
}

/**
 * Resolves any `AtelierPalette`, legacy `AtelierThemeName`, or `ColorWorldName`
 * into a concrete `AtelierPalette`.
 */
export function resolveAtelierPalette(
  input?: AtelierPalette | AtelierThemeName | ColorWorldName,
  fallback: AtelierPalette = COLOR_WORLDS.atelierObsidian.states.establish.palette
): AtelierPalette {
  if (!input) return fallback;
  if (typeof input !== "string") return input;
  if (isColorWorldName(input)) {
    return COLOR_WORLDS[input].states.establish.palette;
  }
  return ATELIER_PALETTES[input] ?? fallback;
}

/**
 * Evaluates a Single Cohesive `ColorWorld` at `frame` across `establish / focus / climax`
 * lighting states (smooth OKLab + veil crossfade) plus at most ONE motivated `climaxPolarityShift`
 * (`>= 42` frames smooth lighting crossfade).
 */
export function evaluateColorWorld(
  frame: number,
  worldInput: ColorWorldName | ColorWorld = "atelierObsidian",
  segments?: ColorWorldStateSegment[],
  options: {
    defaultTransitionFrames?: number;
    climaxPolarityShift?: ClimaxPolarityShiftConfig;
  } = {}
): ResolvedColorWorld {
  const world =
    typeof worldInput === "string"
      ? (COLOR_WORLDS[worldInput] ?? COLOR_WORLDS.atelierObsidian)
      : worldInput;

  const defTrans = Math.max(12, options.defaultTransitionFrames ?? 28);
  const sorted =
    segments && segments.length > 0
      ? [...segments].sort((a, b) => a.startFrame - b.startFrame)
      : [{ startFrame: 0, state: "establish" as ColorWorldStateName }];

  let activeIdx = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (frame >= sorted[i].startFrame) activeIdx = i;
    else break;
  }

  const currSeg = sorted[activeIdx];
  const currState = world.states[currSeg.state] ?? world.states.establish;

  let palette = currState.palette;
  let veilOpacity = currState.veilOpacity;
  let veilColor = currState.veilColor;
  let volumetricIntensity = currState.volumetricIntensity;
  let keyLightAngleDeg = currState.keyLightAngleDeg;
  let depthHazeColor = currState.depthHazeColor;
  let resolvedStateName: ColorWorldStateName = currState.state;

  if (activeIdx > 0) {
    const prevSeg = sorted[activeIdx - 1];
    const prevState = world.states[prevSeg.state] ?? world.states.establish;
    const span = Math.max(1, currSeg.transitionFrames ?? defTrans);
    const rawT = Math.max(0, Math.min(1, (frame - currSeg.startFrame) / span));
    if (rawT < 1) {
      const s = SILK_CURVES.velvetInOut(rawT);
      palette = lerpAtelierPalette(prevState.palette, currState.palette, s);
      veilOpacity = prevState.veilOpacity + (currState.veilOpacity - prevState.veilOpacity) * s;
      veilColor = lerpColorOKLab(prevState.veilColor, currState.veilColor, s);
      volumetricIntensity =
        prevState.volumetricIntensity +
        (currState.volumetricIntensity - prevState.volumetricIntensity) * s;
      keyLightAngleDeg =
        prevState.keyLightAngleDeg +
        (currState.keyLightAngleDeg - prevState.keyLightAngleDeg) * s;
      depthHazeColor = lerpColorOKLab(prevState.depthHazeColor, currState.depthHazeColor, s);
      resolvedStateName = s < 0.5 ? prevState.state : currState.state;
    }
  }

  // Max ONE optional motivated climax polarity shift (strictly >= 42 frames crossfade)
  let polarityShiftProgress = 0;
  const shift = options.climaxPolarityShift;
  if (shift && frame >= shift.startFrame) {
    const inDur = Math.max(42, Math.round(shift.durationFrames ?? 48));
    const inRaw = Math.max(0, Math.min(1, (frame - shift.startFrame) / inDur));
    let amt = SILK_CURVES.velvetInOut(inRaw);

    if (shift.holdFrames !== undefined) {
      const returnStart = shift.startFrame + inDur + Math.max(0, shift.holdFrames);
      if (frame >= returnStart) {
        const retDur = Math.max(42, Math.round(shift.returnFrames ?? inDur));
        const retRaw = Math.max(0, Math.min(1, (frame - returnStart) / retDur));
        amt = 1 - SILK_CURVES.velvetInOut(retRaw);
      }
    }

    polarityShiftProgress = amt;
    if (amt > 0.001) {
      const targetPal = shift.target ?? world.climaxShiftTarget;
      palette = lerpAtelierPalette(palette, targetPal, amt);
      veilColor = lerpColorOKLab(veilColor, targetPal.canvasBase, amt);
      depthHazeColor = lerpColorOKLab(depthHazeColor, targetPal.canvasDeep, amt);
    }
  }

  return {
    world,
    state: resolvedStateName,
    palette,
    hardwareSurface: world.hardwareSurface,
    veilOpacity,
    veilColor,
    volumetricIntensity,
    keyLightAngleDeg,
    depthHazeColor,
    volumetricRayColor: world.volumetricRayColor,
    causticAccentColor: world.causticAccentColor,
    polarityShiftProgress,
  };
}

// ============================================================================
// SHARED THEME & COLORWORLD REACT CONTEXTS (ACYCLIC FOR ALL @harmora/core MODULES)
// ============================================================================

const DEFAULT_RESOLVED_COLOR_WORLD: ResolvedColorWorld = evaluateColorWorld(0, "atelierObsidian");

export const AtelierThemeContext = createContext<AtelierPalette>(ATELIER_PALETTES.obsidianWarm);
export const ColorWorldContext = createContext<ResolvedColorWorld>(DEFAULT_RESOLVED_COLOR_WORLD);

export function useAtelierTheme(): AtelierPalette {
  return useContext(AtelierThemeContext);
}

export function useColorWorld(): ResolvedColorWorld {
  return useContext(ColorWorldContext);
}

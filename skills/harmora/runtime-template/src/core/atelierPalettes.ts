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
// PURE-TS PERCEPTUAL OKLAB COLOR MATH (ZERO DEPENDENCIES)
// ============================================================================

export interface RgbaColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  a: number; // 0..1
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

function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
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

function oklabToRgb(L: number, a: number, b: number): [number, number, number] {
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

export interface AtelierThemeSegment {
  startFrame: number;
  theme: AtelierThemeName;
}

/**
 * Smoothly interpolates ALL 15 AtelierPalette tokens across scene theme segments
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

  const s = SILK_CURVES.velvetInOut(rawT);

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

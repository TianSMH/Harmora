import type { CSSProperties } from "react";
import { FONT_BODY, FONT_DISPLAY, FONT_MONO } from "./fonts";
import type { PaletteMode } from "./types";

export interface SwissPalette {
  mode: PaletteMode;
  bg: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  muted: string;
  hairline: string;
  accent: string;
  accentSoft: string;
  captionBg: string;
  captionText: string;
  captionBorder: string;
}

export const SWISS_ACCENTS = {
  vermilion: "#E63B2E",
  cobalt: "#1D4ED8",
  forest: "#15803D",
  ochre: "#D97706",
  teal: "#0F766E",
} as const;

export const SWISS_PALETTES: Record<PaletteMode, SwissPalette> = {
  paper: {
    mode: "paper",
    bg: "#F7F5F0",
    surface: "#EFECE4",
    surfaceAlt: "#E4DFD3",
    ink: "#141413",
    muted: "#5C5A54",
    hairline: "#D4CFC4",
    accent: "#E63B2E",
    accentSoft: "rgba(230, 59, 46, 0.12)",
    captionBg: "rgba(20, 20, 19, 0.94)",
    captionText: "#F7F5F0",
    captionBorder: "rgba(255, 255, 255, 0.12)",
  },
  ink: {
    mode: "ink",
    bg: "#111113",
    surface: "#1B1B1F",
    surfaceAlt: "#26262C",
    ink: "#F4F2EC",
    muted: "#9B9890",
    hairline: "#2E2E35",
    accent: "#FF4D3D",
    accentSoft: "rgba(255, 77, 61, 0.16)",
    captionBg: "rgba(244, 242, 236, 0.96)",
    captionText: "#141413",
    captionBorder: "rgba(20, 20, 19, 0.14)",
  },
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return `rgba(230, 59, 46, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(230, 59, 46, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getPalette(
  mode: PaletteMode = "paper",
  accentOverride?: string
): SwissPalette {
  const base = SWISS_PALETTES[mode] ?? SWISS_PALETTES.paper;
  if (!accentOverride) return base;
  const resolved =
    SWISS_ACCENTS[accentOverride as keyof typeof SWISS_ACCENTS] ?? accentOverride;
  return {
    ...base,
    accent: resolved,
    accentSoft: hexToRgba(resolved, mode === "paper" ? 0.12 : 0.18),
  };
}

export const SWISS_GRID = {
  width: 1920,
  height: 1080,
  marginX: 80,
  headerTop: 36,
  headerHeight: 48,
  stageTop: 112,
  stageBottom: 868,
  stageHeight: 756,
  stageWidth: 1760,
  captionTop: 888,
  captionHeight: 136,
  columns: 12,
  gutter: 24,
} as const;

export function colWidth(span: number): number {
  const clamped = Math.max(1, Math.min(SWISS_GRID.columns, span));
  const singleCol =
    (SWISS_GRID.stageWidth - SWISS_GRID.gutter * (SWISS_GRID.columns - 1)) /
    SWISS_GRID.columns;
  return singleCol * clamped + SWISS_GRID.gutter * (clamped - 1);
}

export function colX(colStart: number): number {
  const singleCol =
    (SWISS_GRID.stageWidth - SWISS_GRID.gutter * (SWISS_GRID.columns - 1)) /
    SWISS_GRID.columns;
  return colStart * (singleCol + SWISS_GRID.gutter);
}

export const SWISS_TYPE: Record<
  "display" | "h1" | "h2" | "h3" | "body" | "caption" | "mono",
  CSSProperties
> = {
  display: {
    fontFamily: FONT_DISPLAY,
    fontSize: 88,
    fontWeight: 800,
    lineHeight: 1.02,
    letterSpacing: "-0.035em",
  },
  h1: {
    fontFamily: FONT_DISPLAY,
    fontSize: 64,
    fontWeight: 700,
    lineHeight: 1.08,
    letterSpacing: "-0.03em",
  },
  h2: {
    fontFamily: FONT_DISPLAY,
    fontSize: 42,
    fontWeight: 700,
    lineHeight: 1.15,
    letterSpacing: "-0.02em",
  },
  h3: {
    fontFamily: FONT_DISPLAY,
    fontSize: 28,
    fontWeight: 600,
    lineHeight: 1.25,
    letterSpacing: "-0.015em",
  },
  body: {
    fontFamily: FONT_BODY,
    fontSize: 24,
    fontWeight: 400,
    lineHeight: 1.48,
    letterSpacing: "-0.005em",
  },
  caption: {
    fontFamily: FONT_BODY,
    fontSize: 30,
    fontWeight: 600,
    lineHeight: 1.32,
    letterSpacing: "-0.01em",
  },
  mono: {
    fontFamily: FONT_MONO,
    fontSize: 16,
    fontWeight: 500,
    lineHeight: 1.2,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  },
};

export const SWISS_SPRINGS = {
  crisp: { damping: 22, stiffness: 180, mass: 0.8 },
  editorial: { damping: 26, stiffness: 140, mass: 0.9 },
  pop: { damping: 16, stiffness: 260, mass: 0.6 },
} as const;

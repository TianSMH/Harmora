import type { CSSProperties } from "react";
import { loadFont as loadPlusJakartaSans } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as loadInstrumentSerif } from "@remotion/google-fonts/InstrumentSerif";

export const FONT_DISPLAY = '"Plus Jakarta Sans", "Helvetica Neue", Arial, sans-serif';
export const FONT_BODY = '"Inter", "Helvetica Neue", Arial, sans-serif';
export const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
export const FONT_SERIF_ACCENT = '"Instrument Serif", Georgia, "Times New Roman", serif';

/** Lock tabular monospaced numeral advance widths so counters never jitter horizontally. */
export const TABULAR_NUMS_STYLE: CSSProperties = {
  fontVariantNumeric: "tabular-nums",
  fontFeatureSettings: '"tnum" 1',
};

type FontHandle = { fontFamily: string; waitUntilDone: () => Promise<void> };

let loadedHandles: [FontHandle, FontHandle, FontHandle] | null = null;
let loadedSerifHandles: [FontHandle, FontHandle] | null = null;

/**
 * Lazily load OdinVC's Google Fonts on first call (idempotent).
 * Keeps module import 100% network-free so offline styles like @pixel3d can safely import @odin/core.
 */
export function loadOdinFonts(): [FontHandle, FontHandle, FontHandle] {
  if (!loadedHandles) {
    loadedHandles = [
      loadPlusJakartaSans("normal", {
        weights: ["300", "400", "500", "600", "700", "800"],
        subsets: ["latin"],
      }),
      loadInter("normal", {
        weights: ["300", "400", "500", "600", "700"],
        subsets: ["latin"],
      }),
      loadJetBrainsMono("normal", {
        weights: ["400", "500", "600"],
        subsets: ["latin"],
      }),
    ];
  }
  return loadedHandles;
}

/**
 * Lazily load editorial italic & regular Instrument Serif for luxury/atelier contrast accents.
 */
export function loadAtelierSerif(): [FontHandle, FontHandle] {
  if (!loadedSerifHandles) {
    loadedSerifHandles = [
      loadInstrumentSerif("normal", {
        weights: ["400"],
        subsets: ["latin"],
      }),
      loadInstrumentSerif("italic", {
        weights: ["400"],
        subsets: ["latin"],
      }),
    ];
  }
  return loadedSerifHandles;
}

export const waitForFonts = async () => {
  const handles = loadOdinFonts();
  await Promise.all(handles.map((h) => h.waitUntilDone()));
};

export const waitForAtelierFonts = async () => {
  const handles = [...loadOdinFonts(), ...loadAtelierSerif()];
  await Promise.all(handles.map((h) => h.waitUntilDone()));
};

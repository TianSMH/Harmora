import { loadFont as loadPlusJakartaSans } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";

export const FONT_DISPLAY = '"Plus Jakarta Sans", "Helvetica Neue", Arial, sans-serif';
export const FONT_BODY = '"Inter", "Helvetica Neue", Arial, sans-serif';
export const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

type FontHandle = { fontFamily: string; waitUntilDone: () => Promise<void> };

let loadedHandles: [FontHandle, FontHandle, FontHandle] | null = null;

/**
 * Lazily load OdinVC's Google Fonts on first call (idempotent).
 * Keeps module import 100% network-free so offline styles like @pixel3d can safely import @odin/core.
 */
export function loadOdinFonts(): [FontHandle, FontHandle, FontHandle] {
  if (!loadedHandles) {
    loadedHandles = [
      loadPlusJakartaSans("normal", {
        weights: ["500", "600", "700", "800"],
        subsets: ["latin"],
      }),
      loadInter("normal", {
        weights: ["400", "500", "600", "700"],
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

export const waitForFonts = async () => {
  const handles = loadOdinFonts();
  await Promise.all(handles.map((h) => h.waitUntilDone()));
};

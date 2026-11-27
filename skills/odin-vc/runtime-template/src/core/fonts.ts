import { loadFont as loadPlusJakartaSans } from "@remotion/google-fonts/PlusJakartaSans";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";

const jakarta = loadPlusJakartaSans("normal", {
  weights: ["500", "600", "700", "800"],
  subsets: ["latin"],
});

const inter = loadInter("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

const jetbrains = loadJetBrainsMono("normal", {
  weights: ["400", "500", "600"],
  subsets: ["latin"],
});

export const FONT_DISPLAY = `${jakarta.fontFamily}, "Helvetica Neue", Arial, sans-serif`;
export const FONT_BODY = `${inter.fontFamily}, "Helvetica Neue", Arial, sans-serif`;
export const FONT_MONO = `${jetbrains.fontFamily}, ui-monospace, SFMono-Regular, monospace`;

export const waitForFonts = async () => {
  await Promise.all([
    jakarta.waitUntilDone(),
    inter.waitUntilDone(),
    jetbrains.waitUntilDone(),
  ]);
};

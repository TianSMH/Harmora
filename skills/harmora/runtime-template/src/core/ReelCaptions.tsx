import { useMemo } from "react";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_DISPLAY, loadHarmoraFonts } from "./fonts";
import type { TimingData } from "./types";

export interface ReelCaptionsProps {
  timing: TimingData;
  /** Word grouping window in ms (default 720ms => snappy 1-3 word Reel chunks) */
  combineMs?: number;
  /** Highlight color for the actively spoken word */
  activeColor?: string;
  /** Default ink color for non-active words */
  baseColor?: string;
  /** Thick dark outline/stroke color */
  strokeColor?: string;
  /** Vertical position as percentage of frame height (default 78% for 9:16 safe zone) */
  topPct?: number;
  /** Optional explicit font size override */
  fontSize?: number;
  /** Optional timeline offset in ms if narration begins after a visual cold-open */
  audioStartOffsetMs?: number;
}

/**
 * Trendy 9:16 / 16:9 viral Reel captions: bold 1-3 word chunks, crisp thick dark
 * ink outline, and a popping golden-yellow active spoken word.
 */
export const ReelCaptions = ({
  timing,
  combineMs = 720,
  activeColor = "#FFD13B",
  baseColor = "#FFFFFF",
  strokeColor = "#141414",
  topPct,
  fontSize,
  audioStartOffsetMs = 0,
}: ReelCaptionsProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const isPortrait = height > width;

  const resolvedSize = fontSize ?? (isPortrait ? 66 : 54);
  const resolvedTopPct = topPct ?? (isPortrait ? 78 : 84);

  const pages = useMemo(() => {
    const allPages: ReturnType<typeof createTikTokStyleCaptions>["pages"] = [];
    for (const scene of timing.scenes) {
      if (!scene.words || scene.words.length === 0) continue;
      const captions: Caption[] = scene.words.map((w, idx) => {
        const clean = w.text.trim();
        return {
          text: idx === 0 ? clean : ` ${clean}`,
          startMs: w.startMs + audioStartOffsetMs,
          endMs: Math.max(w.startMs + 45, w.endMs) + audioStartOffsetMs,
          timestampMs: w.startMs + audioStartOffsetMs,
          confidence: 1,
        };
      });
      const res = createTikTokStyleCaptions({
        captions,
        combineTokensWithinMilliseconds: combineMs,
      });
      allPages.push(...res.pages);
    }
    return allPages;
  }, [timing.scenes, combineMs, audioStartOffsetMs]);

  const timeMs = (frame / fps) * 1000;
  const activePage = pages.find(
    (p) => timeMs >= p.startMs && timeMs < p.startMs + p.durationMs
  );

  if (!activePage) return null;

  const pageLocalFrame = Math.max(0, Math.round(((timeMs - activePage.startMs) / 1000) * fps));
  const pagePop = spring({
    frame: pageLocalFrame,
    fps,
    config: { damping: 16, stiffness: 320, mass: 0.45 },
  });

  return (
    <div
      style={{
        position: "absolute",
        left: isPortrait ? 56 : 120,
        right: isPortrait ? 56 : 120,
        top: `${resolvedTopPct}%`,
        transform: `translateY(-50%) scale(${(0.92 + pagePop * 0.08).toFixed(4)})`,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        textAlign: "center",
        pointerEvents: "none",
        zIndex: 35,
      }}
    >
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "baseline",
          columnGap: "0.32em",
          rowGap: "0.1em",
          maxWidth: isPortrait ? 940 : 1480,
          fontFamily: FONT_DISPLAY,
          fontSize: resolvedSize,
          fontWeight: 900,
          lineHeight: 1.15,
          letterSpacing: "-0.01em",
          paintOrder: "stroke fill",
          WebkitTextStroke: `${Math.max(8, Math.round(resolvedSize * 0.16))}px ${strokeColor}`,
          textShadow: `0 6px 0 ${strokeColor}, 0 10px 22px rgba(0, 0, 0, 0.55)`,
        }}
      >
        {activePage.tokens.map((token, idx) => {
          const isActive = timeMs >= token.fromMs && timeMs <= token.toMs;
          const cleanWord = token.text.trim().replace(/[—–]/g, ",");
          if (!cleanWord) return null;

          const wordLocalFrame = Math.max(
            0,
            Math.round(((timeMs - token.fromMs) / 1000) * fps)
          );
          const wordPop = isActive
            ? spring({
                frame: wordLocalFrame,
                fps,
                config: { damping: 13, stiffness: 360, mass: 0.4 },
              })
            : 0;

          return (
            <span
              key={`${token.fromMs}-${idx}`}
              style={{
                display: "inline-block",
                color: isActive ? activeColor : baseColor,
                transform: isActive
                  ? `scale(${(1 + 0.09 * wordPop).toFixed(4)})`
                  : undefined,
              }}
            >
              {cleanWord}
            </span>
          );
        })}
      </div>
    </div>
  );
};

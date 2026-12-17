import { useMemo } from "react";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { useCinemaMode } from "./CinemaCanvas";
import { loadHarmoraFonts } from "./fonts";
import { SWISS_GRID, SWISS_TYPE, getPalette } from "./tokens";
import type { TimingData } from "./types";

export interface EditorialCaptionsProps {
  timing: TimingData;
  combineMs?: number;
  cinema?: boolean;
}

function liftHexForDarkBg(hex: string, mixWhite = 0.44): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return "#60A5FA";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return "#60A5FA";
  const lr = Math.round(r + (255 - r) * mixWhite);
  const lg = Math.round(g + (255 - g) * mixWhite);
  const lb = Math.round(b + (255 - b) * mixWhite);
  return `#${lr.toString(16).padStart(2, "0")}${lg.toString(16).padStart(2, "0")}${lb.toString(16).padStart(2, "0")}`;
}

export const EditorialCaptions = ({
  timing,
  combineMs = 2000,
  cinema,
}: EditorialCaptionsProps) => {
  loadHarmoraFonts();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const inCinemaContext = useCinemaMode();
  const isCinema = cinema ?? inCinemaContext;
  const isPortrait = height > width;
  const palette = getPalette(timing.palette, timing.accentColor);

  const activeWordColor = isCinema
    ? "#FFD166"
    : palette.mode === "paper"
      ? liftHexForDarkBg(palette.accent, 0.46)
      : palette.accent;

  const pages = useMemo(() => {
    const allPages: ReturnType<typeof createTikTokStyleCaptions>["pages"] = [];

    for (const scene of timing.scenes) {
      if (scene.words.length === 0) continue;
      const captions: Caption[] = scene.words.map((w, idx) => {
        const clean = w.text.trim();
        return {
          text: idx === 0 ? clean : ` ${clean}`,
          startMs: w.startMs,
          endMs: Math.max(w.startMs + 40, w.endMs),
          timestampMs: w.startMs,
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
  }, [timing.scenes, combineMs]);

  const timeMs = (frame / fps) * 1000;
  const activePage = pages.find(
    (p) => timeMs >= p.startMs && timeMs < p.startMs + p.durationMs
  );

  if (!activePage) {
    return null;
  }

  return (
    <div
      style={{
        position: "absolute",
        left: isPortrait ? 64 : SWISS_GRID.marginX + 80,
        right: isPortrait ? 64 : SWISS_GRID.marginX + 80,
        top: isPortrait ? height - 300 : isCinema ? 936 : SWISS_GRID.captionTop,
        height: isPortrait ? 160 : isCinema ? 108 : SWISS_GRID.captionHeight,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 20,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          backgroundColor: "transparent",
          border: "none",
          borderRadius: 0,
          padding: "6px 16px",
          maxWidth: isPortrait ? 940 : 1440,
          textAlign: "center",
          boxShadow: "none",
          textShadow:
            "0 2px 14px rgba(0, 0, 0, 0.96), 0 1px 4px rgba(0, 0, 0, 0.98), 0 0 26px rgba(0, 0, 0, 0.75)",
          whiteSpace: "pre-wrap",
        }}
      >
        {activePage.tokens.map((token, idx) => {
          const isActive = timeMs >= token.fromMs && timeMs <= token.toMs;
          const isSpoken = timeMs > token.toMs;
          const hasLeadingSpace = token.text.startsWith(" ");
          const wordText = hasLeadingSpace ? token.text.slice(1) : token.text;
          const cleanWord = wordText.replace(/[—–]/g, ",");
          const baseColor = isSpoken
            ? "#F8FAFC"
            : "rgba(248, 250, 252, 0.78)";

          return (
            <span
              key={`${token.fromMs}-${idx}`}
              style={{
                ...SWISS_TYPE.caption,
                fontSize: isPortrait ? 34 : SWISS_TYPE.caption.fontSize,
                color: baseColor,
              }}
            >
              {hasLeadingSpace ? " " : ""}
              <span
                style={{
                  color: isActive ? activeWordColor : baseColor,
                  fontWeight: isActive ? 700 : 600,
                  textDecoration: isActive ? "underline" : "none",
                  textDecorationThickness: isActive ? "2px" : undefined,
                  textUnderlineOffset: isActive ? "6px" : undefined,
                }}
              >
                {cleanWord}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
};

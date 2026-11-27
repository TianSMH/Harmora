import { useMemo } from "react";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { useCinemaMode } from "./CinemaCanvas";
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
          backgroundColor: isCinema ? "rgba(8, 12, 28, 0.90)" : palette.captionBg,
          border: isCinema
            ? "1px solid rgba(255, 255, 255, 0.18)"
            : `1px solid ${palette.captionBorder}`,
          borderRadius: isCinema ? 12 : 8,
          padding: isPortrait ? "16px 26px" : isCinema ? "14px 30px" : "16px 32px",
          maxWidth: isPortrait ? 940 : 1440,
          textAlign: "center",
          boxShadow: isCinema
            ? "inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 14px 34px rgba(0, 0, 0, 0.44)"
            : "0 12px 32px rgba(0, 0, 0, 0.14)",
          whiteSpace: "pre-wrap",
        }}
      >
        {activePage.tokens.map((token, idx) => {
          const isActive = timeMs >= token.fromMs && timeMs <= token.toMs;
          const isSpoken = timeMs > token.toMs;
          const hasLeadingSpace = token.text.startsWith(" ");
          const wordText = hasLeadingSpace ? token.text.slice(1) : token.text;
          const baseColor = isCinema
            ? isSpoken
              ? "#F8FAFC"
              : "rgba(248, 250, 252, 0.72)"
            : isSpoken
              ? palette.captionText
              : palette.mode === "paper"
                ? "rgba(247, 245, 240, 0.72)"
                : "rgba(20, 20, 19, 0.68)";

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
                {wordText}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
};

import { Children, isValidElement, type ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { AudioMix } from "./AudioMix";
import { EditorialCaptions } from "./EditorialCaptions";
import { SWISS_GRID, SWISS_TYPE, getPalette } from "./tokens";
import type { TimingData } from "./types";

export interface SwissStageProps {
  timing: TimingData;
  showGridGuides?: boolean;
  children: ReactNode;
}

export const SwissStage = ({
  timing,
  showGridGuides = false,
  children,
}: SwissStageProps) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const palette = getPalette(timing.palette, timing.accentColor);

  const stageChildren: ReactNode[] = [];
  const overlayChildren: ReactNode[] = [];

  Children.forEach(children, (child) => {
    if (
      isValidElement(child) &&
      (child.type === EditorialCaptions || child.type === AudioMix)
    ) {
      overlayChildren.push(child);
    } else {
      stageChildren.push(child);
    }
  });

  const activeScene =
    timing.scenes.find(
      (s) => frame >= s.startFrame && frame < s.startFrame + s.durationInFrames
    ) ?? timing.scenes[timing.scenes.length - 1];

  const sceneNum = String((activeScene?.index ?? 0) + 1).padStart(2, "0");
  const totalScenes = String(timing.scenes.length).padStart(2, "0");
  const progressPct = Math.min(
    100,
    Math.max(0, (frame / Math.max(1, durationInFrames - 1)) * 100)
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        color: palette.ink,
        overflow: "hidden",
      }}
    >
      {/* Subtle architectural Swiss grid hairlines */}
      <div
        style={{
          position: "absolute",
          left: SWISS_GRID.marginX,
          top: 0,
          width: SWISS_GRID.stageWidth,
          height: SWISS_GRID.height,
          pointerEvents: "none",
          display: "flex",
          gap: SWISS_GRID.gutter,
          opacity: showGridGuides ? 0.55 : 0.16,
        }}
      >
        {Array.from({ length: SWISS_GRID.columns }).map((_, idx) => (
          <div
            key={idx}
            style={{
              flex: 1,
              borderLeft: `1px solid ${palette.hairline}`,
              borderRight:
                idx === SWISS_GRID.columns - 1
                  ? `1px solid ${palette.hairline}`
                  : "none",
            }}
          />
        ))}
      </div>

      {/* Running Top Editorial Header */}
      <header
        style={{
          position: "absolute",
          left: SWISS_GRID.marginX,
          top: SWISS_GRID.headerTop,
          width: SWISS_GRID.stageWidth,
          height: SWISS_GRID.headerHeight,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          zIndex: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 2,
                backgroundColor: palette.accent,
                display: "inline-block",
              }}
            />
            <span style={{ ...SWISS_TYPE.mono, color: palette.ink }}>
              {timing.topicTag}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <span style={{ ...SWISS_TYPE.mono, color: palette.muted }}>
              {activeScene?.title ?? timing.title}
            </span>
            <span
              style={{
                ...SWISS_TYPE.mono,
                color: palette.ink,
                fontWeight: 600,
              }}
            >
              {sceneNum} / {totalScenes}
            </span>
          </div>
        </div>

        {/* Hairline + Continuous Accent Progress Rule */}
        <div
          style={{
            position: "relative",
            width: "100%",
            height: 2,
            backgroundColor: palette.hairline,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              height: 2,
              width: `${progressPct}%`,
              backgroundColor: palette.accent,
            }}
          />
        </div>
      </header>

      {/* Safe Clipped Content Stage (y=112..868) */}
      <main
        style={{
          position: "absolute",
          left: SWISS_GRID.marginX,
          top: SWISS_GRID.stageTop,
          width: SWISS_GRID.stageWidth,
          height: SWISS_GRID.stageHeight,
          overflow: "hidden",
          zIndex: 5,
        }}
      >
        {stageChildren}
      </main>

      {/* Full-canvas overlays (EditorialCaptions, AudioMix) */}
      {overlayChildren}
    </AbsoluteFill>
  );
};

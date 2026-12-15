import React from "react";
import { AbsoluteFill, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { AudioMix } from "./AudioMix";
import { ReelCaptions } from "./ReelCaptions";
import type { SfxCue, TimingData } from "./types";

export interface BlenderShotClip {
  id: string;
  /** Relative path under `<assetPrefix>/media/shots/` or full staticFile path (e.g. "shot-01.mp4") */
  file: string;
  startFrame: number;
  durationInFrames: number;
  playbackRate?: number;
  /** Optional smooth dissolve dip duration in frames at shot entry (default 3f for snappy RickClips flow) */
  dissolveInFrames?: number;
}

export interface BlenderShotStageProps {
  timing: TimingData;
  shots: BlenderShotClip[];
  sfxCues?: SfxCue[];
  bgm?: string | boolean;
  bgmVolume?: number;
  bgmDuckAmount?: number;
  /** Optional custom overlay children (diegetic data badges, HUD callouts, etc.) */
  children?: React.ReactNode;
  /** Caption configuration (defaults to clean bold outlined Reel captions) */
  captions?: {
    combineMs?: number;
    activeColor?: string;
    baseColor?: string;
    strokeColor?: string;
    topPct?: number;
    fontSize?: number;
    disabled?: boolean;
  };
}

/**
 * Universal Remotion Compositor Stage for Headless Blender 5.x Cinema Renders:
 * - Sequences pre-rendered 1080x1920 / 1920x1080 H.264 Blender shot clips cleanly via <OffthreadVideo>
 * - Applies snappy 3-4f cross-dissolves between scenes, subtle vignette, captions, & RMS-balanced AudioMix
 * - Renders final mastered MP4 in ~25 seconds since heavy 3D lighting/GI was already rendered on GPU in Blender!
 */
export const BlenderShotStage: React.FC<BlenderShotStageProps> = ({
  timing,
  shots,
  sfxCues = [],
  bgm = true,
  bgmVolume = 0.16,
  bgmDuckAmount = 0.62,
  children,
  captions,
}) => {
  const frame = useCurrentFrame();
  const prefix = (timing.assetPrefix ?? "active").replace(/^\/+|\/+$/g, "");

  const resolveShotSrc = (file: string) => {
    const clean = file.trim().replace(/^\/+/, "");
    if (clean.includes("/")) return staticFile(clean);
    return staticFile(`${prefix}/media/shots/${clean}`);
  };

  // Compute subtle snappy dissolve veil on shot boundaries where dissolveInFrames > 0
  let dissolveAlpha = 0;
  for (let i = 1; i < shots.length; i++) {
    const d = shots[i].dissolveInFrames ?? 0;
    if (d <= 0) continue;
    const dist = Math.abs(frame - shots[i].startFrame);
    if (dist <= d) {
      const a = interpolate(dist, [0, d], [0.68, 0], { extrapolateRight: "clamp" });
      if (a > dissolveAlpha) dissolveAlpha = a;
    }
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#090e1a", overflow: "hidden" }}>
      {shots.map((shot) => (
        <Sequence
          key={`${shot.id}-${shot.startFrame}`}
          from={shot.startFrame}
          durationInFrames={Math.max(1, shot.durationInFrames)}
        >
          <OffthreadVideo
            src={resolveShotSrc(shot.file)}
            muted
            playbackRate={shot.playbackRate ?? 1}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        </Sequence>
      ))}

      {/* Subtle cinema edge vignette anchoring pure-white captions without muddying AgX colors */}
      <AbsoluteFill
        style={{
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse at 50% 42%, rgba(0,0,0,0) 58%, rgba(6,10,20,0.32) 100%)",
          zIndex: 12,
        }}
      />

      {children}

      {dissolveAlpha > 0.01 ? (
        <AbsoluteFill
          style={{
            backgroundColor: "#0a111f",
            opacity: dissolveAlpha,
            pointerEvents: "none",
            zIndex: 30,
          }}
        />
      ) : null}

      {!captions?.disabled ? (
        <ReelCaptions
          timing={timing}
          combineMs={captions?.combineMs ?? 340}
          activeColor={captions?.activeColor ?? "#FFFFFF"}
          baseColor={captions?.baseColor ?? "#FFFFFF"}
          strokeColor={captions?.strokeColor ?? "#11131B"}
          topPct={captions?.topPct ?? 75}
          fontSize={captions?.fontSize ?? 62}
        />
      ) : null}

      <AudioMix
        timing={timing}
        bgm={bgm}
        bgmVolume={bgmVolume}
        bgmDuckAmount={bgmDuckAmount}
        sfxCues={sfxCues}
      />
    </AbsoluteFill>
  );
};

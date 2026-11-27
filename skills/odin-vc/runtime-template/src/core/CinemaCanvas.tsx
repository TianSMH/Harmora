import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { AudioMix } from "./AudioMix";
import { EditorialCaptions } from "./EditorialCaptions";
import { getMoodAtFrame, type CinemaMood } from "./palettes";
import type { TimingData } from "./types";

export const CinemaModeContext = createContext(false);

export function useCinemaMode(): boolean {
  return useContext(CinemaModeContext);
}

export interface CinemaCanvasProps {
  timing: TimingData;
  moodSegments?: Array<{ startFrame: number; mood: CinemaMood }>;
  accentColor?: string;
  children: ReactNode;
}

interface AmbientStar {
  x: number;
  y: number;
  r: number;
  speedX: number;
  speedY: number;
  phase: number;
  baseAlpha: number;
}

function buildStars(count: number): AmbientStar[] {
  const out: AmbientStar[] = [];
  for (let i = 0; i < count; i++) {
    const s1 = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
    const s2 = Math.sin(i * 78.233 + 1.912) * 43758.5453;
    const s3 = Math.sin(i * 37.719 + 9.431) * 43758.5453;
    const f1 = s1 - Math.floor(s1);
    const f2 = s2 - Math.floor(s2);
    const f3 = s3 - Math.floor(s3);

    out.push({
      x: f1 * 1920,
      y: f2 * 1080,
      r: 1.2 + f3 * 2.4,
      speedX: (f3 - 0.5) * 0.28,
      speedY: -0.15 - f1 * 0.25,
      phase: f2 * Math.PI * 2,
      baseAlpha: 0.14 + f3 * 0.35,
    });
  }
  return out;
}

export const CinemaCanvas = ({
  timing,
  moodSegments,
  accentColor,
  children,
}: CinemaCanvasProps) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const defaultMoods = useMemo<Array<{ startFrame: number; mood: CinemaMood }>>(() => {
    const order: CinemaMood[] = [
      "cosmos",
      "alert",
      "vault",
      "observatory",
      "tunnel",
      "sunrise",
    ];
    return timing.scenes.map((s, idx) => ({
      startFrame: s.startFrame,
      mood: order[idx % order.length],
    }));
  }, [timing.scenes]);

  const activeMoods = moodSegments ?? defaultMoods;
  const atm = getMoodAtFrame(frame, activeMoods, 24);
  const stars = useMemo(() => buildStars(46), []);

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

  const progressPct = Math.min(
    100,
    Math.max(0, (frame / Math.max(1, durationInFrames - 1)) * 100)
  );
  const progressColor = accentColor ?? "#FFD166";

  return (
    <CinemaModeContext.Provider value={true}>
      <AbsoluteFill
        style={{
          background: `linear-gradient(155deg, ${atm.bgTop} 0%, ${atm.bgBottom} 100%)`,
          overflow: "hidden",
        }}
      >
        {/* Atmospheric radial horizon glow */}
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 52% 44%, ${atm.glow}36 0%, ${atm.glow}12 38%, transparent 72%)`,
            pointerEvents: "none",
          }}
        />

        {/* Continuous drifting cosmic/ambient particles */}
        <svg
          width="1920"
          height="1080"
          viewBox="0 0 1920 1080"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
          }}
        >
          {stars.map((star, idx) => {
            const x = (((star.x + frame * star.speedX) % 1920) + 1920) % 1920;
            const y = (((star.y + frame * star.speedY) % 1080) + 1080) % 1080;
            const twinkle = 0.55 + 0.45 * Math.sin(frame * 0.06 + star.phase);
            return (
              <circle
                key={idx}
                cx={x}
                cy={y}
                r={star.r}
                fill="#FFFFFF"
                opacity={star.baseAlpha * twinkle}
              />
            );
          })}
        </svg>

        {/* Full-bleed motion stage */}
        <AbsoluteFill style={{ zIndex: 5 }}>{stageChildren}</AbsoluteFill>

        {/* Subtle cinematic vignette */}
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 58%, rgba(0, 0, 0, 0.36) 100%)",
            pointerEvents: "none",
            zIndex: 12,
          }}
        />

        {/* Whisper-thin 4px progress hairline at top edge */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 4,
            backgroundColor: "rgba(255, 255, 255, 0.08)",
            zIndex: 25,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${progressPct}%`,
              backgroundColor: progressColor,
            }}
          />
        </div>

        {/* Hoisted captions + audio */}
        {overlayChildren}
      </AbsoluteFill>
    </CinemaModeContext.Provider>
  );
};

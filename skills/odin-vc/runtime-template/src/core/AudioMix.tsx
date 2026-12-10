import { Audio, Sequence, interpolate, staticFile, useVideoConfig } from "remotion";
import type { CinemaMood } from "./palettes";
import type { AudioMixProps } from "./types";

type StemKey = "curiosity" | "alert" | "uplift";

function moodToStem(mood: CinemaMood): StemKey {
  if (mood === "alert") return "alert";
  if (mood === "tunnel" || mood === "sunrise") return "uplift";
  return "curiosity";
}

function getStemWeights(
  frame: number,
  segments: Array<{ startFrame: number; mood: CinemaMood }>,
  crossfadeFrames: number
): Record<StemKey, number> {
  const weights: Record<StemKey, number> = { curiosity: 1, alert: 0, uplift: 0 };
  if (segments.length === 0) return weights;

  const sorted = [...segments].sort((a, b) => a.startFrame - b.startFrame);
  let activeIdx = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (frame >= sorted[i].startFrame) activeIdx = i;
    else break;
  }

  const currStem = moodToStem(sorted[activeIdx].mood);
  if (activeIdx === 0) {
    return {
      curiosity: currStem === "curiosity" ? 1 : 0,
      alert: currStem === "alert" ? 1 : 0,
      uplift: currStem === "uplift" ? 1 : 0,
    };
  }

  const prevStem = moodToStem(sorted[activeIdx - 1].mood);
  const elapsed = frame - sorted[activeIdx].startFrame;
  const t = Math.max(0, Math.min(1, elapsed / Math.max(1, crossfadeFrames)));

  weights.curiosity = 0;
  weights.alert = 0;
  weights.uplift = 0;

  if (prevStem === currStem) {
    weights[currStem] = 1;
  } else {
    weights[prevStem] = 1 - t;
    weights[currStem] = t;
  }
  return weights;
}

export const AudioMix = ({
  timing,
  narrationSrc,
  sfxCues = [],
  bgm = true,
  bgmVolume = 0.14,
  moodSegments,
}: AudioMixProps) => {
  const { fps, durationInFrames } = useVideoConfig();
  const resolvedNarrationSrc =
    narrationSrc ?? `${(timing.assetPrefix ?? "active").replace(/^\/+|\/+$/g, "")}/narration.mp3`;
  const sfxFrames = Math.max(105, Math.round(fps * 3.5));
  const fadeInFrames = Math.round(fps * 0.8);
  const fadeOutFrames = Math.round(fps * 1.2);
  const crossfadeFrames = Math.round(fps * 0.8);

  const hasNarration = timing.provider !== "silent" && narrationSrc !== "";
  const envelopeAt = (frame: number) => {
    const fadeIn = interpolate(frame, [0, fadeInFrames], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const fadeOut = interpolate(
      frame,
      [Math.max(0, durationInFrames - fadeOutFrames), durationInFrames],
      [1, 0],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
    );
    const currentMs = (frame / fps) * 1000;
    let speakLevel = 0;
    if (hasNarration && timing.words.length > 0) {
      for (const w of timing.words) {
        const aStart = w.startMs - 140;
        const aEnd = w.endMs + 180;
        if (currentMs >= aStart - 180 && currentMs <= aEnd + 320) {
          const attack = Math.max(0, Math.min(1, (currentMs - (aStart - 180)) / 180));
          const release = Math.max(0, Math.min(1, ((aEnd + 320) - currentMs) / 320));
          const s = attack * attack * (3 - 2 * attack) * (release * release * (3 - 2 * release));
          if (s > speakLevel) speakLevel = s;
        }
      }
    }
    const ducked = bgmVolume * (1 - 0.52 * speakLevel);
    return ducked * fadeIn * fadeOut;
  };

  const useMultiStem = bgm === true && Array.isArray(moodSegments) && moodSegments.length > 0;

  return (
    <>
      {hasNarration ? <Audio src={staticFile(resolvedNarrationSrc)} volume={1} /> : null}

      {sfxCues.map((cue, idx) => (
        <Sequence
          key={`${cue.sound}-${cue.frame}-${idx}`}
          from={Math.max(0, cue.frame)}
          durationInFrames={sfxFrames}
        >
          <Audio
            src={
              cue.sound.includes("/")
                ? staticFile(cue.sound)
                : staticFile(`assets/sfx/${cue.sound}.wav`)
            }
            volume={cue.volume ?? 0.22}
          />
        </Sequence>
      ))}

      {bgm && useMultiStem ? (
        <>
          {(["curiosity", "alert", "uplift"] as const).map((stem) => (
            <Audio
              key={stem}
              loop
              src={staticFile(`assets/bgm/stem-${stem}.wav`)}
              volume={(frame) => {
                const weights = getStemWeights(frame, moodSegments!, crossfadeFrames);
                return envelopeAt(frame) * weights[stem];
              }}
            />
          ))}
        </>
      ) : bgm ? (
        <Audio
          loop
          src={
            typeof bgm === "string" && bgm.trim().length > 0
              ? staticFile(bgm)
              : staticFile("assets/bgm/stem-curiosity.wav")
          }
          volume={(frame) => envelopeAt(frame)}
        />
      ) : null}
    </>
  );
};

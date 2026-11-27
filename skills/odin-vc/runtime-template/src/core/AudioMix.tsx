import { Audio, Sequence, interpolate, staticFile, useVideoConfig } from "remotion";
import type { AudioMixProps } from "./types";

export const AudioMix = ({
  timing,
  narrationSrc = "active/narration.mp3",
  sfxCues = [],
  bgm = true,
  bgmVolume = 0.14,
}: AudioMixProps) => {
  const { fps, durationInFrames } = useVideoConfig();

  const resolveBgmFile = () => {
    if (typeof bgm === "string" && bgm.trim().length > 0) {
      return staticFile(bgm);
    }
    return staticFile("assets/bgm/editorial-pulse.wav");
  };

  return (
    <>
      <Audio src={staticFile(narrationSrc)} volume={1} />

      {sfxCues.map((cue, idx) => (
        <Sequence
          key={`${cue.sound}-${cue.frame}-${idx}`}
          from={Math.max(0, cue.frame)}
          durationInFrames={45}
        >
          <Audio
            src={staticFile(`assets/sfx/${cue.sound}.wav`)}
            volume={cue.volume ?? 0.22}
          />
        </Sequence>
      ))}

      {bgm ? (
        <Audio
          loop
          src={resolveBgmFile()}
          volume={(frame) => {
            const fadeIn = interpolate(frame, [0, 24], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const fadeOut = interpolate(
              frame,
              [Math.max(0, durationInFrames - 36), durationInFrames],
              [1, 0],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
            );
            const currentMs = (frame / fps) * 1000;
            const speaking = timing.words.some(
              (w) => currentMs >= w.startMs - 80 && currentMs <= w.endMs + 140
            );
            const ducked = speaking ? bgmVolume * 0.58 : bgmVolume;
            return ducked * fadeIn * fadeOut;
          }}
        />
      ) : null}
    </>
  );
};

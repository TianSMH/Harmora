import { Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AudioMix,
  EditorialCaptions,
  Eyebrow,
  SWISS_TYPE,
  SwissStage,
  enterUp,
  getPalette,
  type TimingData,
} from "@odin/core";

export const Video = ({ timing }: { timing: TimingData }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palette = getPalette(timing.palette, timing.accentColor);

  return (
    <SwissStage timing={timing}>
      {timing.scenes.map((scene) => (
        <Sequence
          key={scene.id}
          from={scene.startFrame}
          durationInFrames={scene.durationInFrames}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 24,
            }}
          >
            <Eyebrow palette={palette}>{scene.eyebrow ?? "ODIN VC"}</Eyebrow>
            <h1 style={{ ...SWISS_TYPE.display, color: palette.ink, ...enterUp(frame, fps) }}>
              {timing.title}
            </h1>
          </div>
        </Sequence>
      ))}
      <EditorialCaptions timing={timing} />
      {timing.words.length > 0 ? <AudioMix timing={timing} /> : null}
    </SwissStage>
  );
};

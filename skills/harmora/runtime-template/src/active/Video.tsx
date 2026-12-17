import { Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import {
  AudioMix,
  CameraRig,
  CinemaCanvas,
  EditorialCaptions,
  FONT_DISPLAY,
  FONT_MONO,
  ParallaxLayer,
  enterUp,
  sceneBounds30,
  type CameraKeyframe,
  type TimingData,
} from "@harmora/core";

export const Video = ({ timing }: { timing: TimingData }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const keyframes: CameraKeyframe[] = [
    { frame: 0, x: 0, y: 0, zoom: 1 },
    { frame: Math.max(30, timing.totalFrames), x: 0, y: -12, zoom: 1.04, easing: "smooth" },
  ];

  return (
    <CinemaCanvas timing={timing}>
      <CameraRig keyframes={keyframes} sourceFps={30}>
        {timing.scenes.map((scene, idx) => {
          const { start30, dur30 } = sceneBounds30(timing, idx);
          const from = Math.round((start30 / 30) * fps);
          const dur = Math.max(1, Math.round((dur30 / 30) * fps));
          return (
            <Sequence key={scene.id} from={from} durationInFrames={dur}>
              <ParallaxLayer depth={1}>
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 16,
                    textAlign: "center",
                    padding: "0 140px",
                  }}
                >
                  <div
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 16,
                      letterSpacing: "0.18em",
                      color: "#38BDF8",
                      ...enterUp(frame - from, fps),
                    }}
                  >
                    {scene.eyebrow ?? timing.topicTag}
                  </div>
                  <h1
                    style={{
                      fontFamily: FONT_DISPLAY,
                      fontSize: 72,
                      fontWeight: 800,
                      color: "#F8FAFC",
                      margin: 0,
                      ...enterUp(frame - from, fps, 6),
                    }}
                  >
                    {scene.title}
                  </h1>
                </div>
              </ParallaxLayer>
            </Sequence>
          );
        })}
      </CameraRig>
      <EditorialCaptions timing={timing} cinema={true} />
      {timing.words.length > 0 ? <AudioMix timing={timing} /> : null}
    </CinemaCanvas>
  );
};

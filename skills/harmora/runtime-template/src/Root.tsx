import { Composition } from "remotion";
import { Video } from "./active/Video";
import rawTiming from "./active/timing.json";
import type { TimingData } from "./core/types";

const defaultTiming = rawTiming as TimingData;

export const RemotionRoot = () => {
  return (
    <Composition
      id="Harmora"
      component={Video}
      width={defaultTiming.width || 1920}
      height={defaultTiming.height || 1080}
      fps={defaultTiming.fps || 30}
      durationInFrames={Math.max(1, defaultTiming.totalFrames || 90)}
      defaultProps={{ timing: defaultTiming }}
      calculateMetadata={({ props }) => {
        const t = props?.timing ?? defaultTiming;
        return {
          width: t.width || 1920,
          height: t.height || 1080,
          fps: t.fps || 30,
          durationInFrames: Math.max(1, t.totalFrames || 90),
        };
      }}
    />
  );
};

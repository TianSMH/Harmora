import { Composition } from "remotion";
import { Video } from "./active/Video";
import rawTiming from "./active/timing.json";
import type { TimingData } from "./core/types";

const timing = rawTiming as TimingData;

export const RemotionRoot = () => {
  return (
    <Composition
      id="OdinVC"
      component={Video}
      width={timing.width || 1920}
      height={timing.height || 1080}
      fps={timing.fps || 30}
      durationInFrames={Math.max(1, timing.totalFrames || 90)}
      defaultProps={{ timing }}
    />
  );
};

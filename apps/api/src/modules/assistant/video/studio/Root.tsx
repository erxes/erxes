import { Composition } from 'remotion';
import { StudioVideo } from './StudioVideo';
import { type StudioProps, totalDurationFrames, VIDEO_DIMENSIONS } from './types';

const DEFAULT_PROPS: StudioProps = {
  title: 'Summary',
  theme: 'obsidian',
  aspect: '16:9',
  fps: 30,
  scenes: [
    {
      type: 'title',
      durationSeconds: 3,
      heading: 'Summary',
    },
  ],
};

export const RemotionRoot = () => (
  <Composition
    id="StudioVideo"
    component={StudioVideo}
    durationInFrames={90}
    fps={30}
    width={1280}
    height={720}
    defaultProps={DEFAULT_PROPS}
    calculateMetadata={({ props }) => {
      const { width, height } = VIDEO_DIMENSIONS[props.aspect];

      return {
        durationInFrames: totalDurationFrames(props.scenes, props.fps),
        fps: props.fps,
        width,
        height,
      };
    }}
  />
);

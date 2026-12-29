import {
  AbsoluteFill,
  Html5Audio,
  interpolate,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { CodeScene } from './codeScene';
import { CalloutScene, CompareScene } from './compareCalloutScenes';
import { FlowScene } from './flowScene';
import { ChartScene } from './lineDonutChartViews';
import { TableScene } from './tableScene';
import { FONT_MONO, STUDIO_THEMES, type Palette } from './themes';
import { MetricsScene, TitleScene } from './titleMetricsScenes';
import { sceneFrames, type StudioProps, type StudioScene } from './types';

const SceneStage = ({
  scene,
  palette,
  portrait,
}: {
  scene: StudioScene;
  palette: Palette;
  portrait: boolean;
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const fadeIn = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const fadeOut = interpolate(
    frame,
    [Math.max(8, durationInFrames - 8), durationInFrames],
    [1, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  return (
    <AbsoluteFill
      style={{
        padding: portrait ? '96px 40px 84px' : '78px 68px 68px',
        opacity: Math.min(fadeIn, fadeOut),
      }}
    >
      {scene.type === 'title' && <TitleScene scene={scene} palette={palette} />}
      {scene.type === 'metrics' && (
        <MetricsScene scene={scene} palette={palette} portrait={portrait} />
      )}
      {scene.type === 'chart' && <ChartScene scene={scene} palette={palette} />}
      {scene.type === 'table' && <TableScene scene={scene} palette={palette} />}
      {scene.type === 'flow' && <FlowScene scene={scene} palette={palette} portrait={portrait} />}
      {scene.type === 'code' && <CodeScene scene={scene} palette={palette} />}
      {scene.type === 'compare' && (
        <CompareScene scene={scene} palette={palette} portrait={portrait} />
      )}
      {scene.type === 'callout' && <CalloutScene scene={scene} palette={palette} />}
    </AbsoluteFill>
  );
};

export const StudioVideo = (props: StudioProps) => {
  const frame = useCurrentFrame();
  const { durationInFrames, width, height } = useVideoConfig();
  const palette = STUDIO_THEMES[props.theme];
  const portrait = height > width;
  const progress = Math.min(100, Math.max(0, (frame / Math.max(1, durationInFrames - 1)) * 100));
  let offset = 0;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.bg,
        backgroundImage: `radial-gradient(60% 45% at 10% 0%, ${palette.glow} 0%, transparent 70%), radial-gradient(${palette.dot} 1px, transparent 1px)`,
        backgroundSize: '100% 100%, 24px 24px',
      }}
    >
      {props.audioUrl && <Html5Audio src={props.audioUrl} />}
      <div
        style={{
          position: 'absolute',
          top: 28,
          left: 40,
          right: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontFamily: FONT_MONO,
          fontSize: 14,
          color: palette.muted,
          letterSpacing: '0.06em',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span style={{ width: 8, height: 8, borderRadius: 9999, background: palette.accent }} />
          {props.watermark || props.title}
        </span>
        <span>erxes studio</span>
      </div>
      {props.scenes.map((scene, index) => {
        const from = offset;
        const duration = sceneFrames(scene, props.fps);

        offset += duration;

        return (
          <Sequence key={`scene-${index}`} from={from} durationInFrames={duration}>
            <SceneStage scene={scene} palette={palette} portrait={portrait} />
          </Sequence>
        );
      })}
      <div
        style={{
          position: 'absolute',
          left: 40,
          right: 40,
          bottom: 24,
          height: 5,
          borderRadius: 9999,
          background: palette.border,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progress}%`,
            borderRadius: 9999,
            background: `linear-gradient(90deg, ${palette.accent}, ${palette.accent2})`,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

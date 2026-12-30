import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_MONO, FONT_SANS, type Palette } from './themes';
import type { FlowSceneData, FlowStepItem } from './types';

const FlowConnector = ({
  portrait,
  lit,
  palette,
}: {
  portrait: boolean;
  lit: boolean;
  palette: Palette;
}) => (
  <div
    style={{
      width: portrait ? 3 : 32,
      height: portrait ? 28 : 3,
      borderRadius: 9999,
      background: lit ? palette.accent : palette.borderStrong,
      flexShrink: 0,
    }}
  />
);

const FlowStepBadge = ({
  label,
  active,
  palette,
}: {
  label: string;
  active: boolean;
  palette: Palette;
}) => (
  <span
    style={{
      padding: '3px 10px',
      borderRadius: 9999,
      background: active ? palette.accent : palette.sunk,
      color: active ? palette.accentOn : palette.muted,
      fontFamily: FONT_MONO,
      fontSize: 13,
      fontWeight: 700,
      textTransform: 'uppercase',
    }}
  >
    {label}
  </span>
);

const FlowStepCard = ({
  step,
  index,
  total,
  activeStep,
  portrait,
  palette,
}: {
  step: FlowStepItem;
  index: number;
  total: number;
  activeStep: number;
  portrait: boolean;
  palette: Palette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const rise = spring({
    frame: Math.max(0, frame - index * 5),
    fps,
    config: { damping: 16, stiffness: 130 },
  });

  const active = index === activeStep;
  const passed = index <= activeStep;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: portrait ? 'column' : 'row',
        alignItems: 'center',
        gap: 14,
        flex: portrait ? undefined : 1,
      }}
    >
      <div
        style={{
          flex: 1,
          width: portrait ? '100%' : undefined,
          borderRadius: 20,
          border: `2px solid ${active ? palette.accent : passed ? palette.borderStrong : palette.border}`,
          background: active ? palette.raised : palette.bg,
          padding: '22px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          opacity: rise,
          transform: `scale(${active ? 1.04 : 1})`,
          boxShadow: active ? `0 0 36px ${palette.glow}` : 'none',
        }}
      >
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
        >
          <FlowStepBadge label={step.kind ?? `0${index + 1}`} active={active} palette={palette} />
          {step.tag && (
            <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: palette.muted }}>
              {step.tag}
            </span>
          )}
        </div>
        <span style={{ fontFamily: FONT_SANS, fontSize: 21, fontWeight: 700, color: palette.ink }}>
          {step.label}
        </span>
      </div>
      {index < total - 1 && (
        <FlowConnector portrait={portrait} lit={index < activeStep} palette={palette} />
      )}
    </div>
  );
};

export const FlowScene = ({
  scene,
  palette,
  portrait,
}: {
  scene: FlowSceneData;
  palette: Palette;
  portrait: boolean;
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const activeStep = Math.min(
    scene.steps.length - 1,
    Math.floor(interpolate(frame, [0, Math.max(1, durationInFrames - 6)], [0, scene.steps.length])),
  );

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 28,
      }}
    >
      <span
        style={{
          fontFamily: FONT_SANS,
          fontSize: 38,
          fontWeight: 700,
          letterSpacing: '-0.03em',
          color: palette.ink,
        }}
      >
        {scene.heading}
      </span>
      <div
        style={{
          borderRadius: 24,
          border: `1px solid ${palette.borderStrong}`,
          background: palette.surface,
          backgroundImage: `radial-gradient(${palette.dot} 1.5px, transparent 1.5px)`,
          backgroundSize: '20px 20px',
          padding: 34,
          display: 'flex',
          flexDirection: portrait ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
        }}
      >
        {scene.steps.map((step, index) => (
          <FlowStepCard
            key={`${step.label}-${index}`}
            step={step}
            index={index}
            total={scene.steps.length}
            activeStep={activeStep}
            portrait={portrait}
            palette={palette}
          />
        ))}
      </div>
    </div>
  );
};

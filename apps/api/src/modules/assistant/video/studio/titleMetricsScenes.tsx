import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_MONO, FONT_SANS, type Palette } from './themes';
import type { MetricItem, MetricsSceneData, TitleSceneData } from './types';

export const SceneHeading = ({
  heading,
  caption,
  palette,
}: {
  heading: string;
  caption?: string | undefined;
  palette: Palette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 18, stiffness: 130 } });

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [16, 0])}px)`,
      }}
    >
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 40,
          fontWeight: 700,
          letterSpacing: '-0.03em',
          color: palette.ink,
          lineHeight: 1.12,
        }}
      >
        {heading}
      </div>
      {caption && (
        <div style={{ fontFamily: FONT_SANS, fontSize: 19, color: palette.muted }}>{caption}</div>
      )}
    </div>
  );
};

const TitleEyebrow = ({
  label,
  palette,
  progress,
}: {
  label: string;
  palette: Palette;
  progress: number;
}) => (
  <div
    style={{
      alignSelf: 'flex-start',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 10,
      padding: '8px 18px',
      borderRadius: 9999,
      border: `1px solid ${palette.borderStrong}`,
      background: palette.accentSoft,
      color: palette.accent,
      fontFamily: FONT_MONO,
      fontSize: 16,
      fontWeight: 700,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      opacity: progress,
      transform: `translateY(${interpolate(progress, [0, 1], [14, 0])}px)`,
    }}
  >
    <span style={{ width: 9, height: 9, borderRadius: 9999, background: palette.accent }} />
    {label}
  </div>
);

export const TitleScene = ({ scene, palette }: { scene: TitleSceneData; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const head = spring({ frame, fps, config: { damping: 16, stiffness: 110 } });

  const sub = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 18, stiffness: 120 },
  });

  const pill = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: { damping: 16, stiffness: 140 },
  });

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 24,
        padding: '0 24px',
      }}
    >
      {scene.eyebrow && <TitleEyebrow label={scene.eyebrow} palette={palette} progress={head} />}
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 72,
          fontWeight: 800,
          letterSpacing: '-0.04em',
          lineHeight: 1.04,
          color: palette.ink,
          maxWidth: '92%',
          opacity: head,
          transform: `translateY(${interpolate(head, [0, 1], [28, 0])}px)`,
        }}
      >
        {scene.heading}
      </div>
      {scene.subtitle && (
        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: 27,
            lineHeight: 1.38,
            color: palette.muted,
            maxWidth: '78%',
            opacity: sub,
            transform: `translateY(${interpolate(sub, [0, 1], [18, 0])}px)`,
          }}
        >
          {scene.subtitle}
        </div>
      )}
      {scene.badge && (
        <div
          style={{
            alignSelf: 'flex-start',
            marginTop: 8,
            padding: '12px 24px',
            borderRadius: 9999,
            background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2})`,
            color: palette.accentOn,
            fontFamily: FONT_SANS,
            fontSize: 19,
            fontWeight: 700,
            opacity: pill,
            transform: `scale(${interpolate(pill, [0, 1], [0.92, 1])})`,
          }}
        >
          {scene.badge}
        </div>
      )}
    </div>
  );
};

const MetricBadge = ({ label, tone }: { label: string; tone: Palette['tones']['neutral'] }) => (
  <span
    style={{
      padding: '5px 12px',
      borderRadius: 9999,
      border: `1px solid ${tone.border}`,
      background: tone.bg,
      color: tone.fg,
      fontFamily: FONT_MONO,
      fontSize: 15,
      fontWeight: 700,
    }}
  >
    {label}
  </span>
);

const MetricCard = ({
  item,
  index,
  palette,
}: {
  item: MetricItem;
  index: number;
  palette: Palette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const rise = spring({
    frame: Math.max(0, frame - 6 - index * 5),
    fps,
    config: { damping: 16, stiffness: 120 },
  });

  const tone = palette.tones[item.tone ?? 'neutral'];

  return (
    <div
      style={{
        borderRadius: 24,
        border: `1px solid ${palette.borderStrong}`,
        background: palette.surface,
        padding: '28px 30px',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        opacity: rise,
        transform: `translateY(${interpolate(rise, [0, 1], [24, 0])}px)`,
      }}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
      >
        <span
          style={{ fontFamily: FONT_SANS, fontSize: 19, fontWeight: 500, color: palette.muted }}
        >
          {item.label}
        </span>
        {item.change && <MetricBadge label={item.change} tone={tone} />}
      </div>
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 58,
          fontWeight: 800,
          letterSpacing: '-0.04em',
          color: palette.ink,
          lineHeight: 1.05,
        }}
      >
        {item.value}
      </div>
      <div style={{ height: 6, borderRadius: 9999, background: palette.sunk, overflow: 'hidden' }}>
        <div
          style={{
            height: '100%',
            width: `${interpolate(rise, [0, 1], [0, 42 + ((index * 19) % 45)])}%`,
            borderRadius: 9999,
            background: item.tone && item.tone !== 'neutral' ? tone.fg : palette.accent,
          }}
        />
      </div>
    </div>
  );
};

export const MetricsScene = ({
  scene,
  palette,
  portrait,
}: {
  scene: MetricsSceneData;
  palette: Palette;
  portrait: boolean;
}) => {
  const columns = portrait ? 1 : scene.items.length <= 2 ? scene.items.length : 2;

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 32,
      }}
    >
      <SceneHeading heading={scene.heading} caption={scene.caption} palette={palette} />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gap: 22,
        }}
      >
        {scene.items.map((item, index) => (
          <MetricCard key={`${item.label}-${index}`} item={item} index={index} palette={palette} />
        ))}
      </div>
    </div>
  );
};

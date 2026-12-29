import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_MONO, FONT_SANS, type Palette } from './themes';
import { SceneHeading } from './titleMetricsScenes';
import type { CalloutSceneData, CompareColumn, CompareSceneData } from './types';

const CompareCard = ({
  data,
  anim,
  highlight,
  palette,
}: {
  data: CompareColumn;
  anim: number;
  highlight: boolean;
  palette: Palette;
}) => (
  <div
    style={{
      borderRadius: 24,
      border: `1px solid ${highlight ? palette.accent : palette.borderStrong}`,
      background: palette.surface,
      padding: 30,
      display: 'flex',
      flexDirection: 'column',
      gap: 18,
      opacity: anim,
      transform: `translateY(${interpolate(anim, [0, 1], [20, 0])}px)`,
    }}
  >
    <div
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
    >
      <span style={{ fontFamily: FONT_SANS, fontSize: 26, fontWeight: 700, color: palette.ink }}>
        {data.title}
      </span>
      {data.badge && (
        <span
          style={{
            padding: '4px 12px',
            borderRadius: 9999,
            background: highlight ? palette.accentSoft : palette.sunk,
            color: highlight ? palette.accent : palette.muted,
            fontFamily: FONT_MONO,
            fontSize: 14,
            fontWeight: 700,
          }}
        >
          {data.badge}
        </span>
      )}
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {data.items.map((line, lineIndex) => (
        <div
          key={`${line}-${lineIndex}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 16px',
            borderRadius: 14,
            background: palette.sunk,
            border: `1px solid ${palette.border}`,
            fontFamily: FONT_SANS,
            fontSize: 20,
            color: palette.ink,
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 9999,
              flexShrink: 0,
              background: highlight ? palette.accent : palette.muted,
            }}
          />
          <span>{line}</span>
        </div>
      ))}
    </div>
  </div>
);

export const CompareScene = ({
  scene,
  palette,
  portrait,
}: {
  scene: CompareSceneData;
  palette: Palette;
  portrait: boolean;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const leftAnim = spring({
    frame: Math.max(0, frame - 6),
    fps,
    config: { damping: 16, stiffness: 120 },
  });

  const rightAnim = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: { damping: 16, stiffness: 120 },
  });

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
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}
      >
        <SceneHeading heading={scene.heading} palette={palette} />
        {scene.delta && (
          <span
            style={{
              padding: '8px 18px',
              borderRadius: 9999,
              background: palette.accentSoft,
              border: `1px solid ${palette.accent}`,
              color: palette.accent,
              fontFamily: FONT_MONO,
              fontSize: 18,
              fontWeight: 700,
              opacity: rightAnim,
            }}
          >
            {scene.delta}
          </span>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: portrait ? '1fr' : '1fr 1fr', gap: 24 }}>
        <CompareCard data={scene.left} anim={leftAnim} highlight={false} palette={palette} />
        <CompareCard data={scene.right} anim={rightAnim} highlight palette={palette} />
      </div>
    </div>
  );
};

const CalloutTag = ({ tag, index, palette }: { tag: string; index: number; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const anim = spring({
    frame: Math.max(0, frame - 8 - index * 4),
    fps,
    config: { damping: 16, stiffness: 140 },
  });

  return (
    <span
      style={{
        padding: '10px 22px',
        borderRadius: 9999,
        border: `1px solid ${palette.borderStrong}`,
        background: palette.raised,
        color: palette.ink,
        fontFamily: FONT_SANS,
        fontSize: 20,
        fontWeight: 600,
        opacity: anim,
        transform: `translateY(${interpolate(anim, [0, 1], [14, 0])}px)`,
      }}
    >
      {tag}
    </span>
  );
};

export const CalloutScene = ({ scene, palette }: { scene: CalloutSceneData; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: 24,
        padding: '0 40px',
      }}
    >
      {scene.eyebrow && (
        <span
          style={{
            padding: '7px 18px',
            borderRadius: 9999,
            background: palette.accentSoft,
            border: `1px solid ${palette.accent}`,
            color: palette.accent,
            fontFamily: FONT_MONO,
            fontSize: 16,
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            opacity: pop,
          }}
        >
          {scene.eyebrow}
        </span>
      )}
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 58,
          fontWeight: 800,
          letterSpacing: '-0.035em',
          lineHeight: 1.12,
          color: palette.ink,
          maxWidth: '88%',
          opacity: pop,
          transform: `scale(${interpolate(pop, [0, 1], [0.95, 1])})`,
        }}
      >
        {scene.heading}
      </div>
      {scene.tags && scene.tags.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 14,
            marginTop: 8,
          }}
        >
          {scene.tags.map((tag, index) => (
            <CalloutTag key={`${tag}-${index}`} tag={tag} index={index} palette={palette} />
          ))}
        </div>
      )}
    </div>
  );
};

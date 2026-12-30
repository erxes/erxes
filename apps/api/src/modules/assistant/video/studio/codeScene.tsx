import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_MONO, FONT_SANS, type Palette } from './themes';
import type { CodeSceneData } from './types';

const CodeWindowBar = ({ filename }: { filename?: string | undefined }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      padding: '12px 20px',
      borderBottom: '1px solid rgba(255,255,255,0.08)',
      background: '#191716',
    }}
  >
    <span style={{ width: 11, height: 11, borderRadius: 9999, background: '#ef4444' }} />
    <span style={{ width: 11, height: 11, borderRadius: 9999, background: '#f59e0b' }} />
    <span style={{ width: 11, height: 11, borderRadius: 9999, background: '#22c55e' }} />
    {filename && (
      <span style={{ marginLeft: 12, fontFamily: FONT_MONO, fontSize: 14, color: '#a89f96' }}>
        {filename}
      </span>
    )}
  </div>
);

const CodeLineRow = ({
  line,
  lineNumber,
  lit,
  accent,
}: {
  line: string;
  lineNumber: number;
  lit: boolean;
  accent: string;
}) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 20,
      padding: '6px 24px',
      borderLeft: lit ? `4px solid ${accent}` : '4px solid transparent',
      background: lit ? 'rgba(235, 122, 58, 0.16)' : 'transparent',
      opacity: lit ? 1 : 0.45,
      fontFamily: FONT_MONO,
      fontSize: 20,
      lineHeight: 1.45,
    }}
  >
    <span style={{ width: 30, textAlign: 'right', color: '#78716c', userSelect: 'none' }}>
      {lineNumber}
    </span>
    <span style={{ color: '#f5f5f4', whiteSpace: 'pre' }}>{line}</span>
  </div>
);

export const CodeScene = ({ scene, palette }: { scene: CodeSceneData; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const spots = scene.spotlightLines?.length ? scene.spotlightLines : [1];

  const stepIndex = Math.min(
    spots.length - 1,
    Math.floor(interpolate(frame, [0, Math.max(1, durationInFrames - 4)], [0, spots.length])),
  );

  const focusLine = spots[stepIndex] ?? 1;

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 22,
      }}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}
      >
        <span
          style={{
            fontFamily: FONT_SANS,
            fontSize: 36,
            fontWeight: 700,
            letterSpacing: '-0.03em',
            color: palette.ink,
          }}
        >
          {scene.heading}
        </span>
        {scene.callout && (
          <span
            style={{
              padding: '7px 16px',
              borderRadius: 9999,
              background: palette.accentSoft,
              border: `1px solid ${palette.accent}`,
              color: palette.accent,
              fontFamily: FONT_MONO,
              fontSize: 15,
              fontWeight: 700,
            }}
          >
            {scene.callout}
          </span>
        )}
      </div>
      <div
        style={{
          borderRadius: 22,
          border: `1px solid ${palette.borderStrong}`,
          background: '#111010',
          overflow: 'hidden',
        }}
      >
        <CodeWindowBar filename={scene.filename} />
        <div style={{ padding: '16px 0', display: 'flex', flexDirection: 'column' }}>
          {scene.lines.map((line, index) => (
            <CodeLineRow
              key={`line-${index + 1}`}
              line={line}
              lineNumber={index + 1}
              lit={index + 1 === focusLine}
              accent={palette.accent}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

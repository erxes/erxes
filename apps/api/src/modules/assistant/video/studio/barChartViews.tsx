import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_MONO, FONT_SANS, formatChartNumber, type Palette } from './themes';
import type { ChartSceneData } from './types';

export const BarChartView = ({ scene, palette }: { scene: ChartSceneData; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const max = Math.max(...scene.items.map((item) => Math.abs(item.value)), 1);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-around',
        gap: 20,
        height: 360,
        padding: '28px 24px 12px',
      }}
    >
      {scene.items.map((item, index) => {
        const grow = spring({
          frame: Math.max(0, frame - 6 - index * 4),
          fps,
          config: { damping: 16, stiffness: 110 },
        });

        const pct = Math.max(0.06, Math.abs(item.value) / max);
        const color = palette.series[index % palette.series.length] ?? palette.accent;

        return (
          <div
            key={`${item.label}-${index}`}
            style={{
              flex: 1,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 12,
            }}
          >
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 18,
                fontWeight: 700,
                color: palette.ink,
                opacity: grow,
              }}
            >
              {formatChartNumber(item.value, scene.unit)}
            </span>
            <div
              style={{
                width: '70%',
                maxWidth: 96,
                height: `${pct * 74 * grow}%`,
                borderRadius: '18px 18px 8px 8px',
                background: `linear-gradient(180deg, ${color} 0%, ${color}bb 100%)`,
              }}
            />
            <span
              style={{
                fontFamily: FONT_SANS,
                fontSize: 17,
                fontWeight: 500,
                color: palette.muted,
                textAlign: 'center',
              }}
            >
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export const HbarChartView = ({ scene, palette }: { scene: ChartSceneData; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const max = Math.max(...scene.items.map((item) => Math.abs(item.value)), 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, padding: '8px 4px' }}>
      {scene.items.map((item, index) => {
        const grow = spring({
          frame: Math.max(0, frame - 6 - index * 4),
          fps,
          config: { damping: 16, stiffness: 115 },
        });

        const widthPct = Math.max(8, (Math.abs(item.value) / max) * 100 * grow);
        const color = palette.series[index % palette.series.length] ?? palette.accent;

        return (
          <div
            key={`${item.label}-${index}`}
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}
            >
              <span
                style={{ fontFamily: FONT_SANS, fontSize: 20, fontWeight: 600, color: palette.ink }}
              >
                {item.label}
              </span>
              <span
                style={{ fontFamily: FONT_MONO, fontSize: 19, fontWeight: 700, color: palette.ink }}
              >
                {formatChartNumber(item.value, scene.unit)}
              </span>
            </div>
            <div
              style={{
                height: 22,
                borderRadius: 9999,
                background: palette.sunk,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${widthPct}%`,
                  borderRadius: 9999,
                  background: `linear-gradient(90deg, ${color}cc, ${color})`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

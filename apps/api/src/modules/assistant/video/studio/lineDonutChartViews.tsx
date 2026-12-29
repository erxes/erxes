import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { BarChartView, HbarChartView } from './barChartViews';
import { FONT_MONO, FONT_SANS, formatChartNumber, type Palette } from './themes';
import type { ChartItem, ChartSceneData } from './types';

const linePoints = (items: ChartItem[], width: number, height: number) => {
  const values = items.map((item) => item.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const count = Math.max(items.length - 1, 1);

  return items.map((item, index) => ({
    x: 56 + (index / count) * (width - 112),
    y: height - 38 - ((item.value - min) / span) * (height - 76),
    item,
  }));
};

const LineChartView = ({ scene, palette }: { scene: ChartSceneData; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const draw = interpolate(frame, [4, Math.max(20, Math.round(fps * 1.4))], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const points = linePoints(scene.items, 980, 290);
  const count = Math.max(scene.items.length - 1, 1);

  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <svg viewBox="0 0 980 290" style={{ width: '100%', height: 310, overflow: 'visible' }}>
        <path
          d={path}
          fill="none"
          stroke={palette.accent}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
          strokeDasharray={100}
          strokeDashoffset={100 * (1 - draw)}
        />
        {points.map((point, index) => (
          <g key={`${point.item.label}-${index}`} opacity={draw >= index / count - 0.04 ? 1 : 0}>
            <circle
              cx={point.x}
              cy={point.y}
              r={9}
              fill={palette.bg}
              stroke={palette.accent}
              strokeWidth={4}
            />
            <text
              x={point.x}
              y={point.y - 18}
              textAnchor="middle"
              fill={palette.ink}
              fontFamily={FONT_MONO}
              fontSize={16}
              fontWeight={700}
            >
              {formatChartNumber(point.item.value, scene.unit)}
            </text>
          </g>
        ))}
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 24px' }}>
        {scene.items.map((item, index) => (
          <span
            key={`${item.label}-${index}`}
            style={{ fontFamily: FONT_SANS, fontSize: 16, color: palette.muted }}
          >
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
};

const DonutLegend = ({
  items,
  total,
  unit,
  palette,
}: {
  items: ChartItem[];
  total: number;
  unit?: string | undefined;
  palette: Palette;
}) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 280 }}>
    {items.map((item, index) => {
      const share = Math.round((Math.max(0, item.value) / total) * 100);
      const color = palette.series[index % palette.series.length] ?? palette.accent;

      return (
        <div
          key={`${item.label}-${index}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 18,
            padding: '12px 18px',
            borderRadius: 16,
            background: palette.sunk,
            border: `1px solid ${palette.border}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 12, height: 12, borderRadius: 9999, background: color }} />
            <span
              style={{ fontFamily: FONT_SANS, fontSize: 19, fontWeight: 600, color: palette.ink }}
            >
              {item.label}
            </span>
          </div>
          <span
            style={{ fontFamily: FONT_MONO, fontSize: 18, fontWeight: 700, color: palette.ink }}
          >
            {formatChartNumber(item.value, unit)} · {share}%
          </span>
        </div>
      );
    })}
  </div>
);

const DonutChartView = ({ scene, palette }: { scene: ChartSceneData; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const sweep = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 18, stiffness: 90 },
  });

  const total = scene.items.reduce((sum, item) => sum + Math.max(0, item.value), 0) || 1;
  const circumference = 2 * Math.PI * 116;
  let offset = 0;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 48,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ position: 'relative', width: 290, height: 290 }}>
        <svg viewBox="0 0 290 290" style={{ width: 290, height: 290, transform: 'rotate(-90deg)' }}>
          {scene.items.map((item, index) => {
            const share = Math.max(0, item.value) / total;
            const dashOffset = -offset;

            offset += share * circumference;

            return (
              <circle
                key={`${item.label}-${index}`}
                cx={145}
                cy={145}
                r={116}
                fill="none"
                stroke={palette.series[index % palette.series.length] ?? palette.accent}
                strokeWidth={34}
                strokeDasharray={`${Math.max(0, share * circumference * sweep - 4)} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
              />
            );
          })}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span
            style={{ fontFamily: FONT_SANS, fontSize: 34, fontWeight: 800, color: palette.ink }}
          >
            {formatChartNumber(total, scene.unit)}
          </span>
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 13,
              color: palette.muted,
              letterSpacing: '0.1em',
            }}
          >
            TOTAL
          </span>
        </div>
      </div>
      <DonutLegend items={scene.items} total={total} unit={scene.unit} palette={palette} />
    </div>
  );
};

export const ChartScene = ({ scene, palette }: { scene: ChartSceneData; palette: Palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 18, stiffness: 130 } });

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 26,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          opacity: enter,
          transform: `translateY(${interpolate(enter, [0, 1], [14, 0])}px)`,
        }}
      >
        <span style={{ width: 12, height: 12, borderRadius: 9999, background: palette.accent }} />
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
      </div>
      <div
        style={{
          borderRadius: 24,
          border: `1px solid ${palette.borderStrong}`,
          background: palette.surface,
          padding: 30,
        }}
      >
        {scene.kind === 'bar' && <BarChartView scene={scene} palette={palette} />}
        {scene.kind === 'hbar' && <HbarChartView scene={scene} palette={palette} />}
        {scene.kind === 'line' && <LineChartView scene={scene} palette={palette} />}
        {scene.kind === 'donut' && <DonutChartView scene={scene} palette={palette} />}
      </div>
    </div>
  );
};

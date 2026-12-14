import { useMemberAppearance } from '~/modules/appearance/useAppearance';
import './silk.css';

// Each family of curves fans out from one side and folds back across the next.
const waves = [
  (t: number) =>
    `M-290 ${170 + t * 510} C${180 + t * 95} ${75 + t * 1000} ${264 - t * 248} ${1110 - t * 280} ${800 + t * 80} ${893 + t * 130} S${1540 + t * 200} ${375 - t * 105} 1890 ${300 + t * 610}`,
  (t: number) =>
    `M-190 ${970 - t * 290} C${240 - t * 190} ${230 + t * 430} ${390 + t * 65} ${1190 - t * 100} 1000 ${884 + t * 170} S${1180 + t * 530} ${32 + t * 560} 1840 ${125 + t * 345}`,
  (t: number) =>
    `M-230 ${350 + t * 310} C${215 + t * 120} ${470 - t * 350} ${245 - t * 120} ${1010 + t * 245} 925 ${941 - t * 90} S${1470 - t * 76} ${470 + t * 320} 1800 ${576 - t * 400}`,
];

const folds = waves.map((curve, layer) => (
  <g key={curve(0)} style={{ '--silk-delay': `-${layer * 9}s` }}>
    <path d={curve(0.45) + ' L1880 1400 H-290 Z'} fill="url(#silk-satin)" opacity=".28" />
    {Array.from({ length: 81 }, (_, i) => {
      const t = i / 80;
      const d = curve(t);

      return (
        <path
          key={d}
          d={d}
          stroke={i % 4 ? 'url(#silk-satin)' : 'var(--color-white)'}
          strokeWidth={i % 4 ? 1.2 : 2}
          opacity={0.12 + 0.48 * Math.sin(t * 7 + layer) ** 4}
        />
      );
    })}
  </g>
));

export const Silk = () => {
  const { animate } = useMemberAppearance();

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 bg-radial from-chart-50 via-chart-100/50 to-chart-200 hue-rotate-15 dark:from-background dark:via-chart-950 dark:to-chart-900 dark:opacity-60"
    >
      <svg
        data-silk={animate}
        viewBox="0 0 1600 1000"
        preserveAspectRatio="none"
        fill="none"
        className="size-full dark:opacity-70"
      >
        <defs>
          <linearGradient id="silk-satin" x2="1" y2=".25">
            <stop stopColor="var(--color-chart-300)" />
            <stop offset=".18" stopColor="var(--color-chart-500)" />
            <stop offset=".4" stopColor="var(--color-chart-200)" />
            <stop offset=".56" stopColor="var(--color-chart-300)" />
            <stop offset=".68" stopColor="var(--color-chart-50)" />
            <stop offset=".83" stopColor="var(--color-chart-300)" />
            <stop offset="1" stopColor="var(--color-chart-500)" />
          </linearGradient>
        </defs>
        {folds}
      </svg>
    </div>
  );
};

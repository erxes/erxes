import { sharesOf, shareText, type ValueWriter } from '../../artifacts/report/values';
import { numbered } from './children';

const CHART_PALETTE = [
  'var(--a2-series-1)',
  'var(--a2-series-2)',
  'var(--a2-series-3)',
  'var(--a2-series-4)',
  'var(--a2-series-5)',
  'var(--a2-series-6)',
] as const;

export const colorAt = (index: number) =>
  CHART_PALETTE[index % CHART_PALETTE.length] ?? CHART_PALETTE[0];

export interface ChartSeries {
  name: string;
  values: number[];
}

export const numberOf = (value: unknown) => (typeof value === 'number' ? value : 0);

interface TooltipEntry {
  name?: string | number;
  value?: unknown;
  color?: string;
  payload?: { fill?: string };
}

export const ChartTip = ({
  active,
  payload,
  label,
  valueText,
  hideLabel = false,
}: {
  active?: boolean;
  payload?: readonly TooltipEntry[];
  label?: string | number;
  valueText: (n: number) => string;
  hideLabel?: boolean;
}) => {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-xl border border-(--a2-border-strong) bg-(--a2-surface-raised) px-3 py-2 text-xs shadow-lg">
      {!hideLabel && label !== undefined && (
        <p className="mb-1.5 font-semibold text-(--a2-ink)">{String(label)}</p>
      )}
      <div className="flex flex-col gap-1">
        {numbered(payload).map(({ item, at }) => (
          <div key={at} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-(--a2-ink-muted)">
              <span
                aria-hidden
                style={{ '--item-color': item.color ?? item.payload?.fill ?? colorAt(at) }}
                className="size-2 rounded-full bg-(--item-color)"
              />
              {String(item.name ?? '')}
            </span>
            <span className="font-semibold text-(--a2-ink) tabular-nums">
              {valueText(numberOf(item.value))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const LegendBar = ({ series }: { series: ChartSeries[] }) =>
  series.length > 1 ? (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {numbered(series).map(({ item, at }) => (
        <span
          key={at}
          className="inline-flex items-center gap-1.5 rounded-full border border-(--a2-border) bg-(--a2-surface-sunk) px-2.5 py-0.5 text-xs font-medium text-(--a2-ink-muted)"
        >
          <span
            aria-hidden
            style={{ '--item-color': colorAt(at) }}
            className="size-2 shrink-0 rounded-full bg-(--item-color)"
          />
          {item.name}
        </span>
      ))}
    </div>
  ) : null;

export const Shares = ({
  labels,
  series,
  write,
}: {
  labels: string[];
  series: ChartSeries[];
  write: ValueWriter;
}) => {
  const values = series[0]?.values ?? [];
  const { shares } = sharesOf(values);

  return (
    <ul className="flex min-w-44 flex-1 flex-col gap-2 text-sm">
      {numbered(labels).map(({ item: label, at }) => {
        const pct = Math.max(0, Math.min(100, Math.round(shares[at] ?? 0)));

        return (
          <li key={at} className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                style={{ '--item-color': colorAt(at) }}
                className="size-2.5 shrink-0 rounded-full bg-(--item-color)"
              />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-(--a2-ink)">
                {label}
              </span>
              <span className="text-xs font-semibold text-(--a2-ink) tabular-nums">
                {write.long(values[at] ?? 0)}
              </span>
              <span className="w-10 text-right text-2xs font-medium text-(--a2-ink-muted) tabular-nums">
                {shareText(shares[at] ?? 0)}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-(--a2-surface-sunk)">
              <div
                style={{ '--bar-pct': `${pct}%`, '--item-color': colorAt(at) }}
                className="h-full w-(--bar-pct) rounded-full bg-(--item-color)"
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
};

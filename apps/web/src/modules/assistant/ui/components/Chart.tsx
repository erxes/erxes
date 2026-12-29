import { ChartApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { lazy, Suspense } from 'react';
import { LegendBar } from './ChartParts';

const ChartPlot = lazy(async () => {
  const [charts, { chartPlotWith }] = await Promise.all([
    import('recharts'),
    import('./ChartPlot'),
  ]);

  return { default: chartPlotWith(charts) };
});

export const Chart = createComponentImplementation(ChartApi, ({ props }) => {
  const hasLegend = props.kind !== 'pie' && props.series.length > 1;

  return (
    <figure className="a2-card flex min-w-60 flex-1 flex-col gap-4 p-5">
      {(props.title || props.unit || hasLegend) && (
        <figcaption className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="size-2 shrink-0 rounded-full bg-(--a2-accent)" />
            {props.title && (
              <span className="truncate text-sm font-semibold tracking-tight text-(--a2-ink)">
                {props.title}
              </span>
            )}
            {props.unit && (
              <span className="rounded-full border border-(--a2-border) bg-(--a2-surface-sunk) px-2 py-0.5 font-mono text-3xs font-semibold text-(--a2-ink-muted)">
                {props.unit}
              </span>
            )}
          </div>
          {hasLegend && <LegendBar series={props.series} />}
        </figcaption>
      )}
      <Suspense
        fallback={<div className="h-52 w-full animate-pulse rounded-xl bg-(--a2-surface-sunk)" />}
      >
        <ChartPlot
          kind={props.kind}
          labels={props.labels}
          series={props.series}
          unit={props.unit}
        />
      </Suspense>
    </figure>
  );
});

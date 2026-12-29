import { ChartApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { lazy, Suspense } from 'react';

const ChartPlot = lazy(async () => {
  const [charts, { chartPlotWith }] = await Promise.all([
    import('recharts'),
    import('./ChartPlot'),
  ]);

  return { default: chartPlotWith(charts) };
});

export const Chart = createComponentImplementation(ChartApi, ({ props }) => (
  <figure className="a2-card flex min-w-60 flex-1 flex-col gap-3 p-4">
    {(props.title || props.unit) && (
      <figcaption className="flex items-center justify-between gap-2">
        {props.title ? (
          <span className="text-sm font-semibold tracking-tight text-(--a2-ink)">
            {props.title}
          </span>
        ) : (
          <span />
        )}
        {props.unit && (
          <span className="rounded-full border border-(--a2-border) bg-(--a2-surface-sunk) px-2 py-0.5 text-2xs font-semibold text-(--a2-ink-muted)">
            {props.unit}
          </span>
        )}
      </figcaption>
    )}
    <Suspense
      fallback={<div className="h-52 w-full animate-pulse rounded-xl bg-(--a2-surface-sunk)" />}
    >
      <ChartPlot kind={props.kind} labels={props.labels} series={props.series} unit={props.unit} />
    </Suspense>
  </figure>
));

import { nice, ticks as d3Ticks } from 'd3-array';
import { useFormat } from 'erxes-ui';
import { useId } from 'react';
import type * as Recharts from 'recharts';
import { axisOf, type ValueWriter, valueWriter } from '../../artifacts/report/values';
import { type ChartSeries, ChartTip, colorAt, numberOf, Shares } from './ChartParts';

type Charts = typeof Recharts;

export interface ChartPlotProps {
  kind: 'bar' | 'hbar' | 'line' | 'area' | 'pie';
  labels: string[];
  series: ChartSeries[];
  unit?: string;
}

interface PlotProps extends ChartPlotProps {
  charts: Charts;
  write: ValueWriter;
  gradPrefix: string;
}

const LABELLED_MAX = 8;
const DOTS_MAX = 24;
const BAR_WIDTH = 24;
const VALUE_CHAR_WIDTH = 7;
const VALUE_GAP = 14;
const NBSP = '\u00A0';
const ROW_HEIGHT = 36;
const PLOT_HEIGHT = 228;
const LINE_INSET = { left: 20, right: 20 };

const keyOf = (index: number) => `series${index}`;

const rowsOf = (labels: string[], series: ChartSeries[]) =>
  labels.map((label, at) => ({
    label,
    ...Object.fromEntries(series.map(({ values }, index) => [keyOf(index), values[at] ?? 0])),
  }));

const valueLabel = ({ charts, labels, series, write }: PlotProps, position: 'top' | 'right') =>
  (position === 'right' || (series.length === 1 && labels.length <= LABELLED_MAX)) && (
    <charts.LabelList
      position={position}
      offset={7}
      fill="var(--a2-ink)"
      fontSize={11}
      fontWeight={600}
      formatter={(value: unknown) =>
        (position === 'right' ? write.long : write.short)(numberOf(value)).replaceAll(' ', NBSP)
      }
    />
  );

const yAxisTicks = (kind: PlotProps['kind'], values: number[]) => {
  const low = Math.min(...values);
  const high = Math.max(...values);

  if (kind === 'line' && low > 0 && high > low && (high - low) / high < 0.35) {
    const pad = (high - low) * 0.15;
    const [lo, hi] = nice(Math.max(0, low - pad), high + pad, 4);

    return d3Ticks(lo, hi, 4);
  }

  return axisOf(values).ticks;
};

const Axes = ({ charts, kind, series, write }: PlotProps) => {
  const allValues = series.flatMap(({ values }) => values);
  const ticks = yAxisTicks(kind, allValues);
  const top = ticks.at(-1) ?? 1;

  return (
    <>
      <charts.CartesianGrid vertical={false} stroke="var(--a2-border)" strokeDasharray="2 4" />
      <charts.XAxis
        dataKey="label"
        tickLine={false}
        axisLine={{ stroke: 'var(--a2-border)' }}
        tickMargin={8}
        tick={{ fill: 'var(--a2-ink-muted)', fontSize: 11 }}
        padding={kind === 'bar' ? undefined : LINE_INSET}
      />
      <charts.YAxis
        tickLine={false}
        axisLine={false}
        width="auto"
        ticks={ticks}
        domain={[ticks[0] ?? 0, top]}
        tick={{ fill: 'var(--a2-ink-muted)', fontSize: 11 }}
        tickFormatter={(value: number) => write.tick(value, value === top)}
      />
      <charts.Tooltip
        cursor={{ fill: 'var(--a2-surface-hover)', opacity: 0.4 }}
        content={<ChartTip valueText={write.full} />}
      />
    </>
  );
};

const Slices = ({ charts, labels, series, write }: PlotProps) => {
  const values = series[0]?.values ?? [];
  const total = values.reduce((sum, value) => sum + value, 0);

  const slices = labels.map((label, at) => ({
    label,
    value: values[at] ?? 0,
    fill: colorAt(at),
  }));

  return (
    <div className="a2-chart-plot relative size-48 flex-none">
      <charts.PieChart responsive>
        <charts.Tooltip content={<ChartTip hideLabel valueText={write.full} />} />
        <charts.Pie
          data={slices}
          dataKey="value"
          nameKey="label"
          innerRadius="66%"
          outerRadius="92%"
          paddingAngle={slices.length > 1 ? 2.5 : 0}
          cornerRadius={5}
          stroke="none"
        />
      </charts.PieChart>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-semibold tracking-tight text-(--a2-ink) tabular-nums">
          {write.short(total)}
        </span>
        <span className="text-3xs font-medium tracking-wider text-(--a2-ink-subtle) uppercase">
          Total
        </span>
      </div>
    </div>
  );
};

const Rows = (props: PlotProps) => {
  const { charts, labels, series, write } = props;
  const values = series.flatMap((item) => item.values);

  const room =
    Math.max(0, ...values.map((value) => write.long(value).length)) * VALUE_CHAR_WIDTH + VALUE_GAP;

  return (
    <charts.BarChart
      responsive
      layout="vertical"
      data={rowsOf(labels, series)}
      margin={{ right: 4 }}
      barCategoryGap="24%"
    >
      <charts.XAxis
        type="number"
        hide
        domain={[(low: number) => Math.min(0, low), (high: number) => Math.max(0, high)]}
        padding={{
          left: values.some((value) => value < 0) ? room : 0,
          right: values.some((value) => value > 0) ? room : 0,
        }}
      />
      <charts.YAxis
        type="category"
        dataKey="label"
        tickLine={false}
        axisLine={false}
        tick={{ fill: 'var(--a2-ink)', fontSize: 12, fontWeight: 500 }}
        width="auto"
      />
      <charts.Tooltip cursor={false} content={<ChartTip valueText={write.full} />} />
      {series.map((item, index) => (
        <charts.Bar
          key={item.name}
          name={item.name}
          dataKey={keyOf(index)}
          fill={colorAt(index)}
          background={{ fill: 'var(--a2-surface-sunk)', radius: 6 }}
          radius={[0, 6, 6, 0]}
          maxBarSize={18}
        >
          {valueLabel(props, 'right')}
        </charts.Bar>
      ))}
    </charts.BarChart>
  );
};

const Lines = (props: PlotProps) => {
  const { charts, kind, labels, series, gradPrefix } = props;

  const dotOf = (index: number) =>
    labels.length <= DOTS_MAX && {
      r: 3.5,
      fill: colorAt(index),
      stroke: 'var(--a2-surface)',
      strokeWidth: 2,
    };

  const Chart = kind === 'area' ? charts.AreaChart : charts.LineChart;

  return (
    <Chart responsive data={rowsOf(labels, series)} margin={{ top: 22, right: 14 }}>
      {kind === 'area' && (
        <defs>
          {series.map((item, index) => (
            <linearGradient
              key={item.name}
              id={`${gradPrefix}-${index}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor={colorAt(index)} stopOpacity={0.34} />
              <stop offset="100%" stopColor={colorAt(index)} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
      )}
      <Axes {...props} />
      {series.map((item, index) =>
        kind === 'area' ? (
          <charts.Area
            key={item.name}
            name={item.name}
            type="monotone"
            dataKey={keyOf(index)}
            stroke={colorAt(index)}
            strokeWidth={2.5}
            fill={`url(#${gradPrefix}-${index})`}
            dot={dotOf(index)}
            activeDot={{ r: 6, strokeWidth: 2, stroke: 'var(--a2-surface-raised)' }}
          />
        ) : (
          <charts.Line
            key={item.name}
            name={item.name}
            type="monotone"
            dataKey={keyOf(index)}
            stroke={colorAt(index)}
            strokeWidth={2.5}
            dot={dotOf(index)}
            activeDot={{ r: 6, strokeWidth: 2, stroke: 'var(--a2-surface-raised)' }}
          />
        ),
      )}
    </Chart>
  );
};

const Columns = (props: PlotProps) => {
  const { charts, labels, series } = props;

  return (
    <charts.BarChart responsive data={rowsOf(labels, series)} margin={{ top: 22 }} barGap={4}>
      <Axes {...props} />
      {series.map((item, index) => (
        <charts.Bar
          key={item.name}
          name={item.name}
          dataKey={keyOf(index)}
          fill={colorAt(index)}
          radius={[5, 5, 0, 0]}
          maxBarSize={BAR_WIDTH}
        >
          {valueLabel(props, 'top')}
        </charts.Bar>
      ))}
    </charts.BarChart>
  );
};

const Plot = (props: PlotProps) => {
  switch (props.kind) {
    case 'pie':
      return <Slices {...props} />;
    case 'hbar':
      return <Rows {...props} />;
    case 'line':
    case 'area':
      return <Lines {...props} />;
    case 'bar':
      return <Columns {...props} />;
  }
};

const heightOf = ({ kind, labels, series }: ChartPlotProps) =>
  kind === 'hbar'
    ? Math.max(104, labels.length * Math.max(ROW_HEIGHT, series.length * 24) + 16)
    : PLOT_HEIGHT;

export const chartPlotWith = (charts: Charts) => {
  const ChartPlot = (props: ChartPlotProps) => {
    const format = useFormat();
    const gradPrefix = useId().replaceAll(':', '');

    const write = valueWriter(
      format,
      props.unit,
      props.series.flatMap(({ values }) => values),
    );

    if (props.kind === 'pie') {
      return (
        <div className="flex flex-wrap items-center justify-start gap-8 py-1">
          <Slices charts={charts} write={write} gradPrefix={gradPrefix} {...props} />
          <Shares labels={props.labels} series={props.series} write={write} />
        </div>
      );
    }

    return (
      <div
        style={{ '--plot-height': `${heightOf(props)}px` }}
        className="a2-chart-plot h-(--plot-height) w-full min-w-0"
      >
        <Plot charts={charts} write={write} gradPrefix={gradPrefix} {...props} />
      </div>
    );
  };

  return ChartPlot;
};

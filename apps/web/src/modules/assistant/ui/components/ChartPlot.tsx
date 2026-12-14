import { CHART_SERIES } from '@erxes/core-contract';
import {
  type ChartConfig,
  ChartContainer,
  ChartLegendContent,
  ChartTooltipContent,
  useFormat,
} from 'erxes-ui';
import type * as Recharts from 'recharts';
import {
  axisOf,
  sharesOf,
  shareText,
  type ValueWriter,
  valueWriter,
} from '../../artifacts/report/values';
import { numbered } from './children';

type Charts = typeof Recharts;

const colorAt = (index: number) => CHART_SERIES[index % CHART_SERIES.length] ?? CHART_SERIES[0];

interface Series {
  name: string;
  values: number[];
}

export interface ChartPlotProps {
  kind: 'bar' | 'hbar' | 'line' | 'area' | 'pie';
  labels: string[];
  series: Series[];
  unit?: string;
}

interface PlotProps extends ChartPlotProps {
  charts: Charts;
  write: ValueWriter;
}

/** Up to here every mark of a single series carries its value. */
const LABELLED_MAX = 8;

/** Past this many points a line is drawn without a dot on each. */
const DOTS_MAX = 24;

const BAR_WIDTH = 28;

/** About how wide one character of a value label is, and the gap between a bar and its value. */
const VALUE_CHAR_WIDTH = 7;
const VALUE_GAP = 12;

const NBSP = ' ';
const ROW_HEIGHT = 30;
const PLOT_HEIGHT = 220;

const keyOf = (index: number) => `series${index}`;

const rowsOf = (labels: string[], series: Series[]) =>
  labels.map((label, at) => ({
    label,
    ...Object.fromEntries(series.map(({ values }, index) => [keyOf(index), values[at] ?? 0])),
  }));

const configOf = (series: Series[]): ChartConfig =>
  Object.fromEntries(
    series.map(({ name }, index) => [keyOf(index), { label: name, color: colorAt(index) }]),
  );

const numberOf = (value: unknown) => (typeof value === 'number' ? value : 0);

/**
 * A mark's own value beside it. A row always has room at its end; a column or a point carries
 * one only when the chart is small enough for them all.
 */
const valueLabel = ({ charts, labels, series, write }: PlotProps, position: 'top' | 'right') =>
  (position === 'right' || (series.length === 1 && labels.length <= LABELLED_MAX)) && (
    <charts.LabelList
      position={position}
      offset={6}
      className="fill-foreground font-medium"
      formatter={(value: unknown) =>
        // The chart breaks a label at its spaces to fit the plot; a value stays on one line.
        (position === 'right' ? write.long : write.short)(numberOf(value)).replaceAll(' ', NBSP)
      }
    />
  );

/** A line's first and last points keep clear of the plot's edges; a bar's band already does. */
const LINE_INSET = { left: 24, right: 24 };

const Axes = ({ charts, kind, series, write }: PlotProps) => {
  // The round ticks a report page draws; the top one names a unit that is a word.
  const { ticks } = axisOf(series.flatMap(({ values }) => values));
  const top = ticks.at(-1) ?? 1;

  return (
    <>
      <charts.CartesianGrid vertical={false} />
      <charts.XAxis
        dataKey="label"
        tickLine={false}
        axisLine={false}
        tickMargin={6}
        padding={kind === 'bar' ? undefined : LINE_INSET}
      />
      <charts.YAxis
        tickLine={false}
        axisLine={false}
        width="auto"
        ticks={ticks}
        domain={[ticks[0] ?? 0, top]}
        tickFormatter={(value: number) => write.tick(value, value === top)}
      />
      <charts.Tooltip content={<ChartTooltipContent valueText={write.full} />} />
    </>
  );
};

const Slices = ({ charts, labels, series, write }: PlotProps) => {
  const [first] = series;

  const slices = labels.map((label, at) => ({
    label,
    value: first?.values[at] ?? 0,
    fill: colorAt(at),
  }));

  return (
    <charts.PieChart responsive>
      <charts.Tooltip
        content={<ChartTooltipContent nameKey="label" hideLabel valueText={write.full} />}
      />
      <charts.Pie
        data={slices}
        dataKey="value"
        nameKey="label"
        innerRadius="60%"
        paddingAngle={slices.length > 1 ? 1.5 : 0}
        stroke="none"
      />
    </charts.PieChart>
  );
};

/** A pie's parts by name, each with its value and its share of the total. */
const Shares = ({ labels, series, write }: Omit<PlotProps, 'charts'>) => {
  const values = series[0]?.values ?? [];
  const { shares } = sharesOf(values);

  return (
    <ul className="flex min-w-40 flex-1 flex-col gap-1.5 text-sm">
      {numbered(labels).map(({ item: label, at }) => (
        <li key={at} className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden
            style={{ '--item-color': colorAt(at) }}
            className="size-2.5 shrink-0 rounded-xs bg-(--item-color)"
          />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span className="font-medium tabular-nums">{write.long(values[at] ?? 0)}</span>
          <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
            {shareText(shares[at] ?? 0)}
          </span>
        </li>
      ))}
    </ul>
  );
};

/** A ranking: one row per category, longest name and all, with its value at the bar's end. */
const Rows = (props: PlotProps) => {
  const { charts, labels, series, write } = props;

  const values = series.flatMap((item) => item.values);

  // Room past a bar's end for the longest value: right of a gain, left of a loss.
  const room =
    Math.max(0, ...values.map((value) => write.long(value).length)) * VALUE_CHAR_WIDTH + VALUE_GAP;

  return (
    <charts.BarChart
      responsive
      layout="vertical"
      data={rowsOf(labels, series)}
      margin={{ right: 0 }}
      barCategoryGap="22%"
    >
      {/* No axis is drawn, so the longest bar takes the whole lane but its value's room. */}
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
        width="auto"
      />
      <charts.Tooltip cursor={false} content={<ChartTooltipContent valueText={write.full} />} />
      {series.length > 1 && <charts.Legend content={<ChartLegendContent />} />}
      {series.map((item, index) => (
        <charts.Bar
          key={item.name}
          dataKey={keyOf(index)}
          fill={colorAt(index)}
          radius={[0, 4, 4, 0]}
          maxBarSize={18}
        >
          {valueLabel(props, 'right')}
        </charts.Bar>
      ))}
    </charts.BarChart>
  );
};

const Lines = (props: PlotProps) => {
  const { charts, kind, labels, series } = props;

  // A dot in its series' colour, ringed in the surface so crossing lines stay apart.
  const dotOf = (index: number) =>
    labels.length <= DOTS_MAX && {
      r: 5,
      fill: colorAt(index),
      stroke: 'var(--background)',
      strokeWidth: 2,
    };

  const Chart = kind === 'area' ? charts.AreaChart : charts.LineChart;

  return (
    <Chart responsive data={rowsOf(labels, series)} margin={{ top: 20, right: 12 }}>
      <Axes {...props} />
      {series.length > 1 && <charts.Legend content={<ChartLegendContent />} />}
      {series.map((item, index) =>
        kind === 'area' ? (
          <charts.Area
            key={item.name}
            dataKey={keyOf(index)}
            stroke={colorAt(index)}
            strokeWidth={2}
            fill={colorAt(index)}
            fillOpacity={0.12}
            dot={dotOf(index)}
          >
            {valueLabel(props, 'top')}
          </charts.Area>
        ) : (
          <charts.Line
            key={item.name}
            dataKey={keyOf(index)}
            stroke={colorAt(index)}
            strokeWidth={2}
            dot={dotOf(index)}
          >
            {valueLabel(props, 'top')}
          </charts.Line>
        ),
      )}
    </Chart>
  );
};

const Columns = (props: PlotProps) => {
  const { charts, labels, series } = props;

  return (
    <charts.BarChart responsive data={rowsOf(labels, series)} margin={{ top: 20 }} barGap={2}>
      <Axes {...props} />
      {series.length > 1 && <charts.Legend content={<ChartLegendContent />} />}
      {series.map((item, index) => (
        <charts.Bar
          key={item.name}
          dataKey={keyOf(index)}
          fill={colorAt(index)}
          radius={[4, 4, 0, 0]}
          maxBarSize={BAR_WIDTH}
        >
          {valueLabel(props, 'top')}
        </charts.Bar>
      ))}
    </charts.BarChart>
  );
};

/** A pie's parts are its categories, named beside it: it has no series to configure. */
const NO_SERIES: ChartConfig = {};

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

/** A ranking grows with its rows; every other chart keeps one height. */
const heightOf = ({ kind, labels, series }: ChartPlotProps) =>
  kind === 'hbar'
    ? Math.max(96, labels.length * Math.max(ROW_HEIGHT, series.length * 22) + 16)
    : PLOT_HEIGHT;

export const chartPlotWith = (charts: Charts) => {
  const ChartPlot = (props: ChartPlotProps) => {
    const format = useFormat();

    const write = valueWriter(
      format,
      props.unit,
      props.series.flatMap(({ values }) => values),
    );

    if (props.kind === 'pie') {
      return (
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
          <ChartContainer config={NO_SERIES} className="aspect-square size-40 flex-none">
            <Slices charts={charts} write={write} {...props} />
          </ChartContainer>
          <Shares write={write} {...props} />
        </div>
      );
    }

    return (
      <ChartContainer
        config={configOf(props.series)}
        style={{ '--plot-height': `${heightOf(props)}px` }}
        className="aspect-auto h-(--plot-height) w-full"
      >
        <Plot charts={charts} write={write} {...props} />
      </ChartContainer>
    );
  };

  return ChartPlot;
};

import { html, type Markup, percent } from './markup';
import { type Axis, axisOf, sharesOf, shareText, type ValueWriter } from './values';

export interface ChartSeries {
  name: string;
  values: number[];
}

export interface ChartData {
  kind: 'bar' | 'hbar' | 'line' | 'area' | 'pie';
  labels: string[];
  series: ChartSeries[];
}

/** One class per series: the stylesheet gives each its colour, in a fixed order. */
const SERIES = ['s1', 's2', 's3', 's4', 's5', 's6'];

const seriesClass = (index: number) => SERIES[index % SERIES.length] ?? 's1';

/** Up to here every mark carries its value; a fuller chart leaves them to the axis and the data table. */
const LABELLED_MAX = 8;

/** The most labels the category axis writes; a longer one writes every second, third… */
const AXIS_LABELS_MAX = 12;

/** From here a narrow chart drops its value labels and every second category: they would collide. */
const DENSE_FROM = 5;

/** Past this many points a line is drawn without a dot on each. */
const DOTS_MAX = 31;

const valueAt = (series: ChartSeries, at: number) => series.values[at] ?? 0;

/** What a tooltip says: the category, the series when there are several, and the value in full. */
const tipOf = (chart: ChartData, write: ValueWriter, index: number, at: number) => {
  const series = chart.series[index];
  const value = write.full(series ? valueAt(series, at) : 0);
  const label = chart.labels[at] ?? '';

  return chart.series.length > 1
    ? `${label} · ${series?.name ?? ''}: ${value}`
    : `${label}: ${value}`;
};

const grid = (axis: Axis) =>
  axis.ticks.map(
    (tick) =>
      html`<i
        class="grid${tick === 0 ? ' zero' : ''}"
        style="bottom:${percent(axis.at(tick))}"
      ></i>`,
  );

const valueAxis = (axis: Axis, write: ValueWriter) => {
  // The top tick names a unit that is a word: "60 orders", then 40, 20 and 0.
  const texts = axis.ticks.map((tick, at) => write.tick(tick, at === axis.ticks.length - 1));
  const width = Math.max(...texts.map((text) => text.length)) + 1;

  return html`<div class="plot-y" style="width:${width}ch">
    ${axis.ticks.map(
      (tick, at) => html`<span style="bottom:${percent(axis.at(tick))}">${texts[at]}</span>`,
    )}
  </div>`;
};

const categoryAxis = ({ labels }: ChartData) => {
  const every = Math.ceil(labels.length / AXIS_LABELS_MAX);
  const shown = labels.map((label, at) => (at % every === 0 ? label : ''));

  return html`<div class="plot-x">${shown.map((label) => html`<span>${label}</span>`)}</div>`;
};

/** A mark from the zero line to its value: where it starts and how far it reaches, as shares of the axis. */
const reach = (axis: Axis, value: number) => {
  const zero = axis.at(0);
  const end = axis.at(value);

  return { from: Math.min(zero, end), size: Math.abs(end - zero) };
};

/** Near an edge a tooltip opens inwards, so the page never cuts it. */
const tipSide = (x: number) => {
  if (x < 20) return ' tip-start';

  return x > 80 ? ' tip-end' : '';
};

/** The middle of a category's band, as a share of the plot's width. */
const middleOf = (chart: ChartData, at: number) => ((at + 0.5) / chart.labels.length) * 100;

const columns = (chart: ChartData, axis: Axis, write: ValueWriter) => {
  const labelled = chart.series.length === 1 && chart.labels.length <= LABELLED_MAX;

  return html`<div class="bands">
    ${chart.labels.map(
      (_label, at) =>
        html`<div class="band${tipSide(middleOf(chart, at))}">
          ${chart.series.map((series, index) => {
            const value = valueAt(series, at);
            const { from, size } = reach(axis, value);

            return html`<div class="slot">
              <b
                class="bar ${seriesClass(index)}${value < 0 ? ' neg' : ''}"
                style="bottom:${percent(from)};height:${percent(size)}"
                >${labelled && html`<span class="val">${write.short(value)}</span>`}<span
                  class="tip"
                  >${tipOf(chart, write, index, at)}</span
                ></b
              >
            </div>`;
          })}
        </div>`,
    )}
  </div>`;
};

/** Where a point sits in the plot, as shares of its width and height from the bottom left. */
const pointsOf = (chart: ChartData, axis: Axis, series: ChartSeries) =>
  chart.labels.map((_label, at) => ({
    x: middleOf(chart, at),
    y: axis.at(valueAt(series, at)),
  }));

const round = (value: number) => Math.round(value * 100) / 100;

const pathOf = (points: { x: number; y: number }[]) =>
  points.map(({ x, y }, at) => `${at ? 'L' : 'M'}${round(x)} ${round(100 - y)}`).join('');

const areaOf = (points: { x: number; y: number }[], zero: number) => {
  const first = points[0];
  const last = points.at(-1);

  return first && last
    ? `${pathOf(points)}L${round(last.x)} ${round(100 - zero)}L${round(first.x)} ${round(100 - zero)}Z`
    : '';
};

const lines = (chart: ChartData, axis: Axis, write: ValueWriter) => {
  const drawn = chart.series.map((series) => pointsOf(chart, axis, series));
  const dotted = chart.labels.length <= DOTS_MAX;
  const labelled = chart.series.length === 1 && chart.labels.length <= LABELLED_MAX;

  return html`<svg
      class="lines"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      ${drawn.map(
        (points, index) =>
          html`${
              chart.kind === 'area' &&
              html`<path
                class="area ${seriesClass(index)}"
                d="${areaOf(points, axis.at(0))}"
              ></path>`
            }<path
              class="line ${seriesClass(index)}"
              d="${pathOf(points)}"
              vector-effect="non-scaling-stroke"
            ></path>`,
      )}
    </svg>
    ${
      dotted &&
      drawn.map((points, index) =>
        points.map(
          ({ x, y }, at) =>
            html`<i
              class="dot ${seriesClass(index)}${tipSide(x)}"
              style="left:${percent(x)};bottom:${percent(y)}"
              >${labelled && html`<span class="val">${write.short(chart.series[index]?.values[at] ?? 0)}</span>`}<span
                class="tip"
                >${tipOf(chart, write, index, at)}</span
              ></i
            >`,
        ),
      )
    }`;
};

const plot = (chart: ChartData, write: ValueWriter, summary: string) => {
  const axis = axisOf(chart.series.flatMap(({ values }) => values));
  const marks = chart.kind === 'bar' ? columns(chart, axis, write) : lines(chart, axis, write);

  return html`<div
    class="plot${chart.labels.length > DENSE_FROM ? ' dense' : ''}"
    role="img"
    aria-label="${summary}"
  >
    ${valueAxis(axis, write)}
    <div class="plot-box">${grid(axis)}${marks}</div>
    ${categoryAxis(chart)}
  </div>`;
};

const rows = (chart: ChartData, write: ValueWriter, summary: string) => {
  const values = chart.series.flatMap((series) => series.values);
  // No axis is drawn, so the longest bar takes the whole lane.
  const axis = axisOf(values, 'tight');
  // Every lane keeps the same room for its value, so the bars share one scale.
  const room = Math.max(...values.map((value) => write.long(value).length)) + 1;

  return html`<div class="hbars" style="--val:${room}ch" role="img" aria-label="${summary}">
    ${chart.labels.map(
      (label, at) =>
        html`<span class="hlabel">${label}</span
          ><span class="hlanes"
            >${chart.series.map((series, index) => {
              const value = valueAt(series, at);
              const { from, size } = reach(axis, value);

              return html`<span class="hlane"
                ><span class="htrack"
                  ><b
                    class="bar ${seriesClass(index)}${value < 0 ? ' neg' : ''}"
                    style="left:${percent(from)};width:${percent(size)}"
                    ><span class="tip">${tipOf(chart, write, index, at)}</span></b
                  ></span
                ><span class="hval">${write.long(value)}</span></span
              >`;
            })}</span
          >`,
    )}
  </div>`;
};

/** A ring's length in its own units, so a part's share of 100 is its length. */
const RING = 100;

const RING_RADIUS = RING / (2 * Math.PI);

/** The surface left between two parts of the ring. */
const RING_GAP = 0.7;

const ring = (chart: ChartData, write: ValueWriter, summary: string) => {
  const values = chart.series[0]?.values ?? [];
  const { total, shares } = sharesOf(values);

  const starts = shares.map((_share, at) =>
    shares.slice(0, at).reduce((sum, share) => sum + share, 0),
  );

  const gap = shares.filter((share) => share > 0).length > 1 ? RING_GAP : 0;
  const totalText = write.short(total);

  return html`<div class="ring" role="img" aria-label="${summary}">
    <svg viewBox="0 0 42 42" aria-hidden="true">
      ${shares.map((share, at) => {
        const length = Math.max(0, share - gap);

        return html`<circle
          class="part ${seriesClass(at)}"
          cx="21"
          cy="21"
          r="${round(RING_RADIUS)}"
          fill="none"
          stroke-width="5.5"
          stroke-dasharray="${round(length)} ${round(RING - length)}"
          stroke-dashoffset="${round(RING / 4 - (starts[at] ?? 0))}"
        ></circle>`;
      })}
      <text
        class="ring-total${totalText.length > 7 ? ' long' : ''}"
        x="21"
        y="21"
        text-anchor="middle"
        dominant-baseline="central"
      >
        ${totalText}
      </text>
    </svg>
    <ul class="ring-parts">
      ${chart.labels.map(
        (label, at) =>
          html`<li>
            <i class="key ${seriesClass(at)}"></i><span>${label}</span
            ><b>${write.long(values[at] ?? 0)}</b><small>${shareText(shares[at] ?? 0)}</small>
          </li>`,
      )}
    </ul>
  </div>`;
};

const legend = (chart: ChartData) =>
  chart.series.length > 1 &&
  chart.kind !== 'pie' &&
  html`<ul class="legend">
    ${chart.series.map(
      (series, index) => html`<li><i class="key ${seriesClass(index)}"></i>${series.name}</li>`,
    )}
  </ul>`;

/** The chart's numbers as a table, for a reader who wants them exact or cannot see the marks. */
const dataTable = (chart: ChartData, write: ValueWriter, word: string) =>
  html`<details class="chart-data">
    <summary>${word}</summary>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th></th>
            ${chart.series.map((series) => html`<th scope="col" class="num">${series.name}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${chart.labels.map(
            (label, at) =>
              html`<tr>
                <th scope="row">${label}</th>
                ${chart.series.map(
                  (series) => html`<td class="num">${write.full(valueAt(series, at))}</td>`,
                )}
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
  </details>`;

/** What the chart shows, in words: its title and each series' first values. */
const summaryOf = (chart: ChartData, write: ValueWriter, title: string | undefined) => {
  const series = chart.series
    .map(({ name, values }) => {
      const points = chart.labels
        .slice(0, AXIS_LABELS_MAX)
        .map((label, at) => `${label} ${write.full(values[at] ?? 0)}`);

      return `${name}: ${points.join(', ')}`;
    })
    .join('. ');

  return title ? `${title}. ${series}` : series;
};

const marksOf = (chart: ChartData, write: ValueWriter, summary: string) => {
  if (chart.kind === 'pie') return ring(chart, write, summary);

  return chart.kind === 'hbar' ? rows(chart, write, summary) : plot(chart, write, summary);
};

/** A chart as static HTML: its marks sized in percentages, so it is sharp at any width and in print. */
export const chartFigure = (
  chart: ChartData,
  write: ValueWriter,
  words: { title: string | undefined; data: string },
): Markup =>
  html`<figure class="chart">
    ${words.title && html`<figcaption class="block-title">${words.title}</figcaption>`}
    ${legend(chart)} ${marksOf(chart, write, summaryOf(chart, write, words.title))}
    ${dataTable(chart, write, words.data)}
  </figure>`;

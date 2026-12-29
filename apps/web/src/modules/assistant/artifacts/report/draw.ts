import {
  BadgeApi,
  CalloutApi,
  CardApi,
  ChartApi,
  ColumnApi,
  FlowApi,
  ListApi,
  RowApi,
  StatApi,
  TableApi,
  TabsApi,
  TextApi,
} from '@erxes/assistant-catalog';
import { micromark } from 'micromark';
import { gfm, gfmHtml } from 'micromark-extension-gfm';
import { changeSign, optionalText, textOf } from '../../ui/components/values';
import { chartFigure } from './chart';
import { html, type Markup, raw } from './markup';
import { type Format, valueWriter } from './values';

/** One component of the report as the assistant wrote it: its name and its own properties. */
export interface ReportNode {
  component: string;
  props: Record<string, unknown>;
}

type FlowStep = NonNullable<ReturnType<typeof FlowApi.schema.safeParse>['data']>['steps'][number];

type StepKind = FlowStep['kind'];

/** The few words the page itself writes, in the member's language. */
interface ReportWords {
  /** The line that opens a chart's numbers as a table. */
  data: string;
  steps: Record<StepKind, string>;
}

/** What a page is drawn from: the report's components and how the member reads them. */
export interface ReportSheet {
  nodes: ReadonlyMap<string, ReportNode>;
  format: Format;
  words: ReportWords;
  /** Writes a record's name where the text holds its reference. */
  named: (text: string) => string;
}

interface Drawing extends ReportSheet {
  /** How many more components the page may draw. */
  budget: { left: number };
}

/**
 * The most components one page draws. A component may sit in several places, so twenty-five
 * that each hold the next one twice would draw sixteen million: past this the report has no page.
 */
const DRAWN_MAX = 2000;

type Draw = (
  drawing: Drawing,
  node: ReportNode['props'],
  trail: readonly string[],
) => Markup | null | undefined;

const TONES = { good: 'up', bad: 'down', neutral: '', info: '', warning: '' } as const;

const SIGNS = { gain: ' up', loss: ' down' } as const;

const signOf = (text: string) => {
  const sign = changeSign(text);

  return sign ? SIGNS[sign] : '';
};

const child = (drawing: Drawing, id: string, trail: readonly string[]): Markup | null => {
  const node = drawing.nodes.get(id);

  // A component that holds itself would never end.
  if (!node || trail.includes(id)) return null;

  drawing.budget.left -= 1;

  if (drawing.budget.left < 0) return null;

  return DRAWN[node.component]?.(drawing, node.props, [...trail, id]) ?? null;
};

const children = (drawing: Drawing, refs: unknown, trail: readonly string[]) =>
  Array.isArray(refs)
    ? refs.map((ref) => (typeof ref === 'string' ? child(drawing, ref, trail) : null))
    : [];

const text: Draw = ({ named }, node) => {
  const props = TextApi.schema.safeParse(node).data;

  if (!props) return null;

  const written = micromark(named(textOf(props.text)), {
    extensions: [gfm()],
    htmlExtensions: [gfmHtml()],
  });

  return html`<div class="text${props.variant === 'caption' ? ' caption' : ''}">
    ${raw(written)}
  </div>`;
};

const row: Draw = (drawing, node, trail) => {
  const props = RowApi.schema.safeParse(node).data;

  if (!props) return null;

  const refs = Array.isArray(props.children) ? props.children : [];

  // A row of nothing but headline numbers keeps them the same width, however many wrap.
  const stats =
    refs.length > 0 && refs.every((ref) => drawing.nodes.get(ref)?.component === 'Stat');

  return html`<div class="${stats ? `stats n${refs.length}` : 'row'}">
    ${children(drawing, refs, trail)}
  </div>`;
};

const column: Draw = (drawing, node, trail) => {
  const props = ColumnApi.schema.safeParse(node).data;

  return props && html`<div class="col">${children(drawing, props.children, trail)}</div>`;
};

const list: Draw = (drawing, node, trail) => {
  const props = ListApi.schema.safeParse(node).data;

  return (
    props &&
    html`<div class="${props.direction === 'horizontal' ? 'row' : 'col'}">
      ${children(drawing, props.children, trail)}
    </div>`
  );
};

const card: Draw = (drawing, node, trail) => {
  const props = CardApi.schema.safeParse(node).data;

  return props && html`<section class="card">${child(drawing, props.child, trail)}</section>`;
};

/** A page has no tabs to press: each one is a section under its title. */
const tabs: Draw = (drawing, node, trail) => {
  const props = TabsApi.schema.safeParse(node).data;

  return (
    props &&
    html`<div class="col">
      ${props.tabs.map(
        (tab) =>
          html`<section class="tab">
            <h3>${textOf(tab.title)}</h3>
            ${child(drawing, tab.child, trail)}
          </section>`,
      )}
    </div>`
  );
};

const stat: Draw = (_drawing, node) => {
  const props = StatApi.schema.safeParse(node).data;

  if (!props) return null;

  const change = optionalText(props.change);

  return html`<div class="kpi">
    <span>${textOf(props.label)}</span><strong>${textOf(props.value)}</strong>${
      change && html`<small class="change ${TONES[props.tone ?? 'neutral']}">${change}</small>`
    }
  </div>`;
};

const badge: Draw = (_drawing, node) => {
  const props = BadgeApi.schema.safeParse(node).data;

  return props && html`<span class="badge ${props.tone ?? 'neutral'}">${textOf(props.text)}</span>`;
};

const table: Draw = ({ named }, node) => {
  const props = TableApi.schema.safeParse(node).data;

  if (!props) return null;

  const classOf = (at: number, cell: string) => {
    const heading = props.columns[at];

    return `${heading?.align === 'end' ? 'num' : ''}${heading?.signed ? signOf(cell) : ''}`.trim();
  };

  return html`<figure class="table-block">
    ${props.title && html`<figcaption class="block-title">${props.title}</figcaption>`}
    <div class="scroll">
      <table>
        <thead>
          <tr>
            ${props.columns.map(
              (heading, at) =>
                html`<th scope="col" class="${classOf(at, '')}">${heading.label}</th>`,
            )}
          </tr>
        </thead>
        <tbody>
          ${props.rows.map(
            (cells, line) =>
              html`<tr class="${line + 1 === props.highlight ? 'highlight' : ''}">
                ${props.columns.map((_column, at) => {
                  const cell = named(cells[at] ?? '');

                  return html`<td class="${classOf(at, cell)}">${cell}</td>`;
                })}
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
  </figure>`;
};

const chart: Draw = ({ format, words }, node) => {
  const props = ChartApi.schema.safeParse(node).data;

  if (!props) return null;

  const write = valueWriter(
    format,
    props.unit,
    props.series.flatMap(({ values }) => values),
  );

  return chartFigure(props, write, { title: props.title, data: words.data });
};

const callout: Draw = (_drawing, node) => {
  const props = CalloutApi.schema.safeParse(node).data;

  if (!props) return null;

  const more = optionalText(props.text);

  return html`<aside class="callout ${props.tone ?? 'info'}" role="note">
    <strong>${textOf(props.title)}</strong>${more && html`<span>${more}</span>`}
  </aside>`;
};

const steps = ({ named, words }: Drawing, items: readonly FlowStep[]) =>
  html`<ol class="steps">
    ${items.map(
      (step) =>
        html`<li class="step">
          <i>${words.steps[step.kind]}</i><span>${named(step.text)}</span>
        </li>`,
    )}
  </ol>`;

const flow: Draw = (drawing, node) => {
  const props = FlowApi.schema.safeParse(node).data;

  if (!props) return null;

  return html`<figure class="flow">
    ${props.title && html`<figcaption class="block-title">${props.title}</figcaption>`}
    ${steps(drawing, props.steps)}
    ${
      props.branches &&
      props.branches.length > 0 &&
      html`<div class="branches">
        ${props.branches.map(
          (branch) =>
            html`<section class="branch">
              <b>${branch.label}</b>${steps(drawing, branch.steps)}
            </section>`,
        )}
      </div>`
    }
  </figure>`;
};

const DRAWN: Record<string, Draw | undefined> = {
  Text: text,
  Row: row,
  Column: column,
  List: list,
  Card: card,
  Tabs: tabs,
  Divider: () => html`<hr />`,
  Stat: stat,
  Badge: badge,
  Table: table,
  Chart: chart,
  Callout: callout,
  Flow: flow,
};

/** The report's components as HTML, from its root down. Null when it draws nothing, or too much. */
export const drawReport = (sheet: ReportSheet) => {
  const drawing = { ...sheet, budget: { left: DRAWN_MAX } };
  const drawn = child(drawing, 'root', []);

  return drawing.budget.left < 0 ? null : drawn;
};

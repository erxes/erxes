import { A2uiError } from '@a2ui/agent';
import { z } from 'zod';
import { uiParts } from './ui';

/** The components a report may hold: the ones that show something and take no input. */
const STATIC = new Set([
  'Text',
  'Row',
  'Column',
  'List',
  'Card',
  'Tabs',
  'Divider',
  'Stat',
  'Badge',
  'Table',
  'Chart',
  'Callout',
  'Flow',
]);

const Component = z.looseObject({ id: z.string(), component: z.string() });

type Component = z.infer<typeof Component>;

const Surface = z.looseObject({
  createSurface: z.looseObject({ components: z.array(Component).min(1) }),
});

const Chart = z.looseObject({
  kind: z.string(),
  labels: z.array(z.string()),
  series: z.array(z.looseObject({ name: z.string(), values: z.array(z.number()) })),
});

const Table = z.looseObject({
  columns: z.array(z.unknown()),
  rows: z.array(z.array(z.string())),
  highlight: z.number().optional(),
});

const PIE_PARTS_MAX = 6;

/**
 * A value read from the data model, computed by a function, or children repeated per item of a
 * list in it (`componentId`): a report has no data model.
 */
const isBound = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(isBound);

  if (typeof value !== 'object' || value === null) return false;

  return (
    '@path' in value ||
    '@call' in value ||
    'componentId' in value ||
    Object.values(value).some(isBound)
  );
};

const chartProblem = ({ id, ...node }: Component) => {
  const chart = Chart.parse(node);
  const uneven = chart.series.find(({ values }) => values.length !== chart.labels.length);

  if (uneven) {
    return `Chart "${id}" has ${chart.labels.length} labels but series "${uneven.name}" has ${uneven.values.length} values: give one value per label.`;
  }

  if (chart.kind !== 'pie') return null;

  if (chart.series.length !== 1) return `Chart "${id}" is a pie: give it exactly one series.`;

  if (chart.labels.length > PIE_PARTS_MAX) {
    return `Chart "${id}" is a pie with ${chart.labels.length} parts: keep at most ${PIE_PARTS_MAX}, or use hbar.`;
  }

  return chart.series[0]?.values.some((value) => value < 0)
    ? `Chart "${id}" is a pie with a negative value: use bar.`
    : null;
};

const tableProblem = ({ id, ...node }: Component) => {
  const table = Table.parse(node);
  const width = table.columns.length;
  const uneven = table.rows.findIndex((row) => row.length !== width);

  if (uneven >= 0) {
    return `Table "${id}" has ${width} columns but row ${uneven + 1} has ${table.rows[uneven]?.length} cells: give one cell per column.`;
  }

  return table.highlight !== undefined && table.highlight > table.rows.length
    ? `Table "${id}" highlights row ${table.highlight} but has ${table.rows.length} rows.`
    : null;
};

const componentProblem = (node: Component) => {
  if (!STATIC.has(node.component)) {
    return `A report is a static page and cannot hold a ${node.component} ("${node.id}"). Use only ${[...STATIC].join(', ')}.`;
  }

  if (isBound(node)) {
    return `"${node.id}" reads a data path or calls a function. A report has no data model: write every value in place.`;
  }

  if (node.component === 'Chart') return chartProblem(node);

  return node.component === 'Table' ? tableProblem(node) : null;
};

const TAGGED = /<a2ui>[\s\S]*<\/a2ui>/;

/** What the member will not see, or null: a report is one block and nothing else. */
const blockProblem = (parts: ReturnType<typeof uiParts>) => {
  const blocks = parts.filter((part) => part.type === 'a2ui');

  if (parts.some((part) => part.type === 'text' && part.text.trim())) {
    return 'Text outside the <a2ui> block is not part of the report: put it in a Text component.';
  }

  if (blocks.length !== 1) return 'A report is exactly one <a2ui> block.';

  const [surface, ...others] = blocks[0]?.a2ui ?? [];
  const components = Surface.safeParse(surface).data?.createSurface.components;

  if (!components || others.length) return 'A report is one surface with a root component.';

  return components.map(componentProblem).find((problem) => problem !== null) ?? null;
};

/**
 * A report as the assistant wrote it, checked: one interface block of static components that
 * the panel draws as a page. Returns the block, tagged; throws what to fix, for the assistant.
 */
export const reportSource = (content: string) => {
  const source = TAGGED.test(content) ? content : `<a2ui>\n${content}\n</a2ui>`;

  try {
    const problem = blockProblem(uiParts(source));

    if (problem) throw new Error(`${problem} Write the report again.`);
  } catch (error) {
    if (error instanceof A2uiError) {
      throw new Error(`The report could not be drawn: ${error.message} Write the report again.`, {
        cause: error,
      });
    }

    throw error;
  }

  return source;
};

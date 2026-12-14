import { z } from 'zod';
import { uiParts } from '../../ui/answer';
import { drawReport, type ReportNode, type ReportSheet } from './draw';
import { html } from './markup';

const Surface = z.looseObject({
  createSurface: z.looseObject({
    components: z.array(z.looseObject({ id: z.string(), component: z.string() })),
  }),
});

type Nodes = ReadonlyMap<string, ReportNode>;

/** The reports read so far: a chat shows the same one on every render. */
const read = new Map<string, Nodes | null>();

const READ_MAX = 24;

const nodesOf = (source: string): Nodes | null => {
  try {
    const block = uiParts(source).find((part) => part.type === 'a2ui');
    const surface = Surface.safeParse(block?.a2ui[0]).data;

    return surface
      ? new Map(
          surface.createSurface.components.map(({ id, component, ...props }) => [
            id,
            { component, props },
          ]),
        )
      : null;
  } catch {
    // The API checked the block when it was written; one this catalog no longer reads has no page.
    return null;
  }
};

const nodesIn = (source: string) => {
  const known = read.get(source);

  if (known !== undefined) return known;

  const nodes = nodesOf(source);

  if (read.size >= READ_MAX) read.delete(read.keys().next().value ?? '');

  read.set(source, nodes);

  return nodes;
};

/**
 * A report's page body: its title, then its components as static HTML that the report
 * stylesheet lays out. Null when the source cannot be read.
 */
export const reportBody = (
  report: { title: string; content: string },
  context: Omit<ReportSheet, 'nodes'>,
) => {
  const nodes = nodesIn(report.content);
  const drawn = nodes && drawReport({ ...context, nodes });

  return drawn
    ? html`<h1>${report.title}</h1>
        ${drawn}`.html
    : null;
};

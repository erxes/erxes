import {
  ASSISTANT_ARTIFACT_MAX_CHARS,
  AssistantArtifact,
  AssistantArtifactFormat,
} from '@erxes/core-contract';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { agentTool } from '~/modules/agents/tool';
import { cleanArtifactHtml } from '../artifactHtml';

const ArtifactInput = z.object({
  format: AssistantArtifactFormat.describe(
    'html for a report or dashboard, csv for a table to open in a spreadsheet, markdown for a document',
  ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('The deliverable title, such as "Q3 sales by city", not a greeting'),
  content: z
    .string()
    .trim()
    .min(1)
    .max(ASSISTANT_ARTIFACT_MAX_CHARS)
    .describe(
      'The whole file without code fences: HTML, comma-separated CSV with a header row, or Markdown',
    ),
});

type ArtifactInput = z.infer<typeof ArtifactInput>;

const EXTENSIONS = { html: 'html', csv: 'csv', markdown: 'md' } as const;

/** Refuses what publishing would cut (`cleanArtifactHtml`), so every report the panel shows publishes as it is. */
const checkHtml = (html: string) => {
  const removed = cleanArtifactHtml(html)?.removed ?? ['markup that reads differently each time'];

  if (removed.length) {
    throw new Error(
      `The HTML has ${removed.join(', ')}. Reports are static pages: no scripts, event handlers, forms or outside resources; links only to http, https or mailto addresses. Draw charts with inline SVG or CSS and write the file again.`,
    );
  }
};

const checkCsv = (csv: string) => {
  const rows = z
    .array(z.array(z.string()))
    .parse(parse(csv, { relax_column_count: true, skip_empty_lines: true, bom: true }));

  const width = rows[0]?.length ?? 0;

  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one data row');

  rows.forEach((row, index) => {
    if (row.length !== width) {
      throw new Error(
        `Row ${index + 1} has ${row.length} columns; the header has ${width}. Quote values that contain commas and write the file again.`,
      );
    }
  });
};

/** A file name from the title: letters and digits joined by `-`, with the format's extension. */
export const artifactFileName = ({ title, format }: Pick<ArtifactInput, 'title' | 'format'>) => {
  const base = title
    .replace(/\.(html?|csv|md)$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);

  return `${base || 'document'}.${EXTENSIONS[format]}`;
};

const artifactOf = (input: ArtifactInput) => {
  if (input.format === 'html') checkHtml(input.content);

  if (input.format === 'csv') checkCsv(input.content);

  return AssistantArtifact.parse({ ...input, filename: artifactFileName(input) });
};

export const createArtifact = agentTool({
  name: 'createArtifact',
  description:
    'Deliver a file the member asked for: an HTML report or dashboard, a CSV table or a Markdown document. The panel shows it as a card with a preview and downloads (CSV also as Excel, Markdown also as Word and PDF). Never use it for an ordinary answer, a greeting or a question. It changes no workspace records.',
  input: ArtifactInput,
  execute: artifactOf,
});

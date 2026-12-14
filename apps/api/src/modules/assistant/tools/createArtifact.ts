import {
  ASSISTANT_ARTIFACT_MAX_CHARS,
  AssistantArtifact,
  type AssistantArtifactFormat,
  AssistantWrittenFormat,
} from '@erxes/core-contract';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { agentTool } from '~/modules/agents/tool';
import { reportSource } from '../reportSource';

const ArtifactInput = z.object({
  format: AssistantWrittenFormat.describe(
    'report for a report or dashboard, csv for a table to open in a spreadsheet, markdown for a document',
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
      'The whole file without code fences. A report is one interface block from <a2ui> to </a2ui>, written as in a reply; a csv is comma-separated with a header row; a markdown document is Markdown',
    ),
});

type ArtifactInput = z.infer<typeof ArtifactInput>;

const EXTENSIONS: Record<AssistantArtifactFormat, string> = {
  report: 'html',
  html: 'html',
  csv: 'csv',
  markdown: 'md',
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
export const artifactFileName = ({
  title,
  format,
}: {
  title: string;
  format: AssistantArtifactFormat;
}) => {
  const base = title
    .replace(/\.(html?|csv|md)$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);

  return `${base || 'document'}.${EXTENSIONS[format]}`;
};

const artifactOf = (input: ArtifactInput) => {
  if (input.format === 'csv') checkCsv(input.content);

  const content = input.format === 'report' ? reportSource(input.content) : input.content;

  return AssistantArtifact.parse({ ...input, content, filename: artifactFileName(input) });
};

export const createArtifact = agentTool({
  name: 'createArtifact',
  description:
    'Deliver a file the member asked for: a report or dashboard, a CSV table or a Markdown document. The panel shows it as a card with a preview and downloads (a report also as PDF and as a page anyone with its link can open, CSV also as Excel, Markdown also as Word and PDF). Never use it for an ordinary answer, a greeting or a question. It changes no workspace records.',
  input: ArtifactInput,
  execute: artifactOf,
});

import {
  ASSISTANT_ARTIFACT_MAX_CHARS,
  AssistantArtifact,
  type AssistantArtifactFormat,
  AssistantWrittenFormat,
} from '@erxes/core-contract';
import type { EntryRecord } from '@earendil-works/pi-durable';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { logger } from '~/logger';
import { toolOutputsOf } from '~/modules/agents/runs';
import { agentTool } from '~/modules/agents/tool';
import {
  createWorkspace,
  type WorkspaceHandle,
} from '~/modules/agents/workspace/workspace.service';
import type { WorkspaceToolScope } from '~/modules/agents/workspace/workspaceTools';
import { reportSource } from '../reportSource';
import { startedByWorkflow } from './workflowRun';

const log = logger.child({ component: 'assistant' });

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
  description: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .describe(
      'What it holds, in one short line shown under the title, such as "Won deals and revenue per city, July to September"',
    ),
  content: z
    .string()
    .trim()
    .min(1)
    .max(ASSISTANT_ARTIFACT_MAX_CHARS)
    .optional()
    .describe(
      'The whole file without code fences. A report is one interface block from <a2ui> to </a2ui>, written as in a reply; a csv is comma-separated with a header row; a markdown document is Markdown. Leave out when passing workspacePath.',
    ),
  workspacePath: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe(
      'Relative path of a file already saved in the thread workspace (for example by runCode). Leave out when passing content.',
    ),
});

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

const artifactOf = (input: ArtifactInput, written: string) => {
  if (input.format === 'csv') checkCsv(written);

  const content = input.format === 'report' ? reportSource(written) : written;

  return AssistantArtifact.parse({ ...input, content, filename: artifactFileName(input) });
};

type ArtifactInput = z.infer<typeof ArtifactInput>;

/** What a workspace file holds, for an artifact made of it. */
const contentAt = async (workspace: WorkspaceHandle, path: string) => {
  const read = await workspace.readText(path);

  if (!read.ok) throw new Error(read.message);

  const content = read.text.trim();

  if (!content) throw new Error('The workspace file is empty');

  if (content.length > ASSISTANT_ARTIFACT_MAX_CHARS) {
    throw new Error(
      `The workspace file is too large for an artifact (at most ${ASSISTANT_ARTIFACT_MAX_CHARS} characters)`,
    );
  }

  return content;
};

/**
 * Puts the artifact among its agent's files, in a folder of its own so it replaces no working
 * file. A report is kept as its source, which Files draws as the page. One that finds no room
 * there is still delivered in the chat.
 */
const keep = async (workspace: WorkspaceHandle, artifact: AssistantArtifact) => {
  const name =
    artifact.format === 'report'
      ? artifact.filename.replace(/\.html$/, '.report')
      : artifact.filename;

  const saved = await workspace.writeText(`artifacts/${name}`, artifact.content, {
    summary: artifact.description,
  });

  if (!saved.ok) {
    log.warn({ code: saved.code, name }, 'assistant: could not save an artifact to the files');
  }
};

const CREATE_ARTIFACT = 'createArtifact';

/** The files a run delivered with `createArtifact`, in order. */
export const madeArtifacts = (run: readonly EntryRecord[]) =>
  toolOutputsOf(run, CREATE_ARTIFACT).flatMap(
    (output) => AssistantArtifact.safeParse(output).data ?? [],
  );

export const createArtifactTool = (scope: WorkspaceToolScope) =>
  agentTool({
    name: CREATE_ARTIFACT,
    outputLimits: { maxBytes: 1024 * 1024 },
    description:
      'Deliver a file the member asked for: a report or dashboard, a CSV table or a Markdown document. Pass either inline content or a workspacePath saved by runCode or writeWorkspace. The chat shows its title and description, and opens it beside the chat with downloads (a report also as PDF and as a page anyone with its link can open, CSV also as Excel, Markdown also as Word and PDF). It is also saved to your files under artifacts/, where one of the same title replaces it. Never use it for an ordinary answer, a greeting or a question. It changes no workspace records.',
    input: ArtifactInput,
    execute: async (input, call) => {
      if (input.format === 'report' && (await startedByWorkflow(call))) {
        throw new Error(
          'Workflow runs deliver results directly in chat, not as separate HTML reports. Write the update directly in your chat reply with concise prose and an <a2ui> block when structured.',
        );
      }

      const hasContent = input.content !== undefined;
      const hasPath = input.workspacePath !== undefined;

      if (hasContent === hasPath) {
        throw new Error('Provide either content or workspacePath, not both');
      }

      const workspace = createWorkspace(
        { ...scope, caller: () => scope.caller(call) },
        call.api,
        call.context,
      );

      const artifact = artifactOf(
        input,
        input.content ?? (await contentAt(workspace, input.workspacePath ?? '')),
      );

      // A table or document made of a workspace file is among the files already.
      if (hasContent || artifact.format === 'report') await keep(workspace, artifact);

      return artifact;
    },
  });

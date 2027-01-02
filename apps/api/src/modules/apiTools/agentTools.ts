import { enterScope } from '@erxes/core-db';
import { z } from 'zod';
import { isReadOnlyConversation } from '~/modules/agents/subagent';
import { type AgentToolCall, agentTool } from '~/modules/agents/tool';
import { createWorkspace } from '~/modules/agents/workspace/workspace.service';
import { storeServerFile } from '~/modules/files/files.service';
import {
  CallApiInput,
  type CallKind,
  callProcedure,
  SEARCH_MAX,
  searchApi,
  type ToolScope,
} from './calls';
import { ASSISTANT_CODE_LIMITS, programGate } from './codeMode';
import { opensFiles, readOwnFile } from './fileAccess';
import type { ChangeGate } from './gate';
import { programLimits, runApiProgram } from './program';
import { bounded, longResult, outlineOf, refusal, RESULT_FILES } from './results';

/** The assistant's programs: they never wait behind MCP clients'. */
const gate = programGate();

const OUTLINE_MAX = 10_000;

const READ_MAX = 30_000;

export const CODE_MODE_INSTRUCTIONS = `Code mode is on: runCode runs a JavaScript program in a sandbox with searchApi(query, limit) (returns { procedures }), callApi(procedure, input) (returns { ok: true, result, changed } or { ok: false, code, message } — always read .result after checking .ok), and readFile(id) (returns { name, text, truncated }). Use it to page through records, join and aggregate them, and compute totals, shares, deltas and scenarios, then return one JSON value; console.log lines come back too. To save large or binary outputs instead of returning them inline, use workspace: list(prefix), readText(path) (returns { ok, text, path, fileId }), readJson(path) (returns { ok, data, path, fileId } — read .data), readBase64(path) (returns { ok, base64, path, fileId }), writeText(path, content, { contentType?, summary? }), writeJson(path, value, { summary? }), writeBase64(path, base64, { contentType?, summary? }), delete(path). Use documents for real spreadsheets and Word files saved to the workspace: writeXlsx(path, { sheets: [{ name?, headers?, rows, columns?, freezeHeader? }], summary? }) (cells are strings, numbers, booleans, null, or { value, type?: 'string'|'number'|'boolean'|'date'|'formula', format?, bold?, italic?, align?, color?, backgroundColor?, wrap? }), readXlsx({ path } | { fileId }, { sheet?, maxRows? }), writeCsv(path, { headers?, rows, bom?, summary? }), parseCsv({ path } | { fileId } | { text }, { columns?, delimiter?, maxRows? }), writeDocx(path, { markdown, summary? }). Returned file entries include fileId and downloadPath, the link to give the member; pass workspacePath to createArtifact to present a CSV, Markdown, or report file in chat. To compute over a whole attachment or a long result kept as a file, call readFile(id) inside the program rather than reading it in parts. To import or update many records, do the whole job in one runCode program, not small batches: first look up which rows already exist, then create only the missing ones and update the rest, so running it again never makes duplicates. Return counts of created, updated, skipped and failed rows with the first few errors. ${programLimits(ASSISTANT_CODE_LIMITS)}`;

type Caller = Awaited<ReturnType<ToolScope['caller']>>;

/** The call a change belongs to: what the agent said it does, and whether a program makes it. */
export interface ChangeSource {
  title: string | undefined;
  program: boolean;
}

export type AgentToolScope = Omit<ToolScope, 'caller' | 'changes'> & {
  caller: (call: AgentToolCall) => Promise<Caller>;
  changes?: (call: AgentToolCall, source: ChangeSource) => ChangeGate;
  keepsLongResults?: true;
};

const forCall = (scope: AgentToolScope, call: AgentToolCall, source?: ChangeSource): ToolScope => ({
  ...scope,
  changes: source && scope.changes?.(call, source),
  caller: () => scope.caller(call),
  stopped: call.signal,
  runsOn: async () => (await call.api.agent(call.context)).model,
});

const kindForCall = async (call: AgentToolCall): Promise<CallKind> =>
  (await isReadOnlyConversation(call.api, call.context)) ? 'read' : 'any';

type Answer = Awaited<ReturnType<typeof callProcedure>>;

const keptAsFile = async (scope: ToolScope, procedure: string, answer: Answer) => {
  const json = longResult(answer);

  if (json === null || !('result' in answer)) return answer;

  const member = await scope.caller();

  if (!member || !opensFiles(member)) return bounded(answer);

  const file = await enterScope(member, scope.orgId, () =>
    storeServerFile(scope.orgId, {
      name: `${procedure}.json`,
      contentType: 'application/json',
      body: Buffer.from(json),
      source: RESULT_FILES.source,
    }),
  );

  const { result, ...rest } = answer;

  return {
    ...rest,
    truncated: true,
    fileId: file.id,
    outline: outlineOf(result).slice(0, OUTLINE_MAX),
    note: `The result is too long to show, so it was kept whole as file ${file.id} for ${RESULT_FILES.days} days. outline shows its shape: each list its first item and how many more it has. Read it with readFile and this id.`,
  };
};

/** searchApi and callApi, for an agent that runs as the scope's caller. */
export const apiTools = (scope: AgentToolScope) => [
  agentTool({
    name: 'searchApi',
    description:
      'Find the erxes API procedures for a task, including those of installed plugins. Search with plain words (e.g. "customers by email", "create tag"). Returns each procedure with its method, summary, description (its rules and errors) and input JSON schema. One marked allowed: false exists, but your access does not reach it: its records are hidden from you, so say so instead of working around it.',
    input: z.object({
      query: z.string().trim().min(1).max(200),
      limit: z.int().min(1).max(SEARCH_MAX).optional(),
    }),
    execute: ({ query, limit }, call) => searchApi(forCall(scope, call), query, limit),
  }),
  agentTool({
    name: 'callApi',
    description:
      'Run one erxes API procedure with your permissions. Pass the procedure name from searchApi and one input object.',
    input: CallApiInput,
    execute: async ({ procedure, input, title }, call) => {
      const tools = forCall(scope, call, { title, program: false });
      const answer = await callProcedure(tools, procedure, input, await kindForCall(call));

      return scope.keepsLongResults ? keptAsFile(tools, procedure, answer) : bounded(answer);
    },
  }),
];

export const readFileTool = (scope: AgentToolScope) =>
  agentTool({
    name: 'readFile',
    outputLimits: { maxBytes: 256 * 1024 },
    description: `Read the text of a file of yours by its id (an attachment or long result) or by its workspace path (e.g. "analysis/summary.json"). Pass either id or path, plus offset and limit in characters, at most ${READ_MAX} at a time; total is the file's length and more says whether text follows. To compute over a whole file, call readFile(id) or workspace.readText(path) inside runCode.`,
    input: z.object({
      id: z.string().trim().min(1).max(64).optional(),
      path: z.string().trim().min(1).max(200).optional(),
      offset: z.int().min(0).optional(),
      limit: z.int().min(1).max(READ_MAX).optional(),
    }),
    execute: async ({ id, path, offset = 0, limit = READ_MAX }, call) => {
      const hasId = id !== undefined;
      const hasPath = path !== undefined;

      if (hasId === hasPath) {
        return refusal('INVALID_INPUT', 'Pass either id or path, not both');
      }

      const tools = forCall(scope, call);

      const read =
        path !== undefined
          ? await createWorkspace(tools, call.api, call.context).readText(path)
          : await readOwnFile(tools, id ?? '');

      if (!('text' in read)) return read;

      const end = offset + limit;

      return {
        name: read.name,
        text: read.text.slice(offset, end),
        offset,
        total: read.text.length,
        more: end < read.text.length,
        ...(read.truncated ? { truncated: true } : {}),
      };
    },
  });

/** runCode: a program over searchApi, callApi, workspace and documents. */
export const runCode = (scope: AgentToolScope) =>
  agentTool({
    name: 'runCode',
    description:
      'Run a JavaScript program in a sandbox that can call searchApi, callApi, readFile, workspace.*, and documents.* (Excel/CSV/Word helpers) to compute over records and write outputs to the thread workspace. Write the body of an async function and return one JSON summary value.',
    input: z.object({
      code: z.string().min(1).max(20_000),
      title: z
        .string()
        .trim()
        .optional()
        .describe(
          'What this program does, in a few plain words the member reads in the chat, e.g. "Total sales by month" or "Check ledger accounts". Always give it.',
        ),
    }),
    execute: async ({ code, title }, call) => {
      const tools = forCall(scope, call, { title, program: true });

      return runApiProgram(tools, code, {
        kind: await kindForCall(call),
        workspace: createWorkspace(tools, call.api, call.context),
        gate,
        limits: ASSISTANT_CODE_LIMITS,
        signal: call.signal,
      });
    },
  });

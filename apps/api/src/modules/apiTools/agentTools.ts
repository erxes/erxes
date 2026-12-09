import { enterScope } from '@erxes/core-db';
import { z } from 'zod';
import { type AgentToolCall, agentTool } from '~/modules/agents/tool';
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
import { opensFiles, programLimits, readOwnFile, runApiProgram } from './program';
import { bounded, longResult, outlineOf, RESULT_FILES } from './results';

/** The assistant's programs: they never wait behind MCP clients'. */
const gate = programGate();

const OUTLINE_MAX = 10_000;

const READ_MAX = 30_000;

export const CODE_MODE_INSTRUCTIONS = `Code mode is on: runCode runs a JavaScript program in a sandbox with two async functions, searchApi(query, limit) and callApi(procedure, input), which work like the tools of the same names and return their results. Use it to page through records, join and aggregate them, and compute totals, shares, deltas and scenarios, then return one JSON value; console.log lines come back too. To compute over a whole attachment or a long result kept as a file, call readFile(id) inside the program rather than reading it in parts. To import or update many records, do the whole job in one runCode program, not small batches: first look up which rows already exist, then create only the missing ones and update the rest, so running it again never makes duplicates. Return counts of created, updated, skipped and failed rows with the first few errors. ${programLimits(ASSISTANT_CODE_LIMITS)}`;

type Caller = Awaited<ReturnType<ToolScope['caller']>>;

export type AgentToolScope = Omit<ToolScope, 'caller'> & {
  caller: (call: AgentToolCall) => Promise<Caller>;
  keepsLongResults?: true;
  kind?: CallKind;
};

const forCall = (scope: AgentToolScope, call: AgentToolCall): ToolScope => ({
  ...scope,
  caller: () => scope.caller(call),
});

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
    execute: ({ query, limit }, call) => searchApi(forCall(scope, call), query, limit, scope.kind),
  }),
  agentTool({
    name: 'callApi',
    description:
      'Run one erxes API procedure with your permissions. Pass the procedure name from searchApi and one input object.',
    input: CallApiInput,
    execute: async ({ procedure, input }, call) => {
      const tools = forCall(scope, call);
      const answer = await callProcedure(tools, procedure, input, scope.kind);

      return scope.keepsLongResults ? keptAsFile(tools, procedure, answer) : bounded(answer);
    },
  }),
];

export const readFileTool = (scope: AgentToolScope) =>
  agentTool({
    name: 'readFile',
    description: `Read the text of a file of yours by its id: an attachment, or a long result kept as a file. Pass offset and limit in characters, at most ${READ_MAX} at a time; total is the file's length and more says whether text follows. To compute over a whole file, call readFile(id) inside runCode.`,
    input: z.object({
      id: z.string().trim().min(1).max(64),
      offset: z.int().min(0).optional(),
      limit: z.int().min(1).max(READ_MAX).optional(),
    }),
    execute: async ({ id, offset = 0, limit = READ_MAX }, call) => {
      const read = await readOwnFile(forCall(scope, call), id);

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

/** runCode: a program over searchApi and callApi, for compute over many records. */
export const runCode = (scope: AgentToolScope) =>
  agentTool({
    name: 'runCode',
    description:
      'Run a JavaScript program in a sandbox that can call searchApi, callApi and readFile, to compute over many records or a whole attached file and return one JSON value. Write the body of an async function and return the result.',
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
    execute: ({ code }, call) =>
      runApiProgram(forCall(scope, call), code, {
        kind: 'any',
        gate,
        limits: ASSISTANT_CODE_LIMITS,
        signal: call.signal,
      }),
  });

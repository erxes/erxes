import { enterScope } from '@erxes/core-db';
import { z } from 'zod';
import { type AgentToolCall, agentTool } from '~/modules/agents/tool';
import { storeServerFile } from '~/modules/files/files.service';
import { CallApiInput, callProcedure, SEARCH_MAX, searchApi, type ToolScope } from './calls';
import { programGate } from './codeMode';
import { opensFiles, PROGRAM_LIMITS, runApiProgram } from './program';
import { bounded, longResult, outlineOf, RESULT_FILES } from './results';

/** The assistant's programs: they never wait behind MCP clients'. */
const gate = programGate();

const OUTLINE_MAX = 10_000;

export const CODE_MODE_INSTRUCTIONS = `Code mode is on: runCode runs a JavaScript program in a sandbox with two async functions, searchApi(query, limit) and callApi(procedure, input), which work like the tools of the same names and return their results. Use it to page through records, join and aggregate them, and compute totals, shares, deltas and scenarios, then return one JSON value; console.log lines come back too. When an attachment was cut off or outlined, read it with readFile and its id from the [Attachment] line, and work through it in batches of runCode calls. ${PROGRAM_LIMITS}`;

type Caller = Awaited<ReturnType<ToolScope['caller']>>;

export type AgentToolScope = Omit<ToolScope, 'caller'> & {
  caller: (call: AgentToolCall) => Promise<Caller>;
  keepsLongResults?: true;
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
    execute: ({ query, limit }, call) => searchApi(forCall(scope, call), query, limit),
  }),
  agentTool({
    name: 'callApi',
    description:
      'Run one erxes API procedure with your permissions. Pass the procedure name from searchApi and one input object.',
    input: CallApiInput,
    execute: async ({ procedure, input }, call) => {
      const tools = forCall(scope, call);
      const answer = await callProcedure(tools, procedure, input);

      return scope.keepsLongResults ? keptAsFile(tools, procedure, answer) : bounded(answer);
    },
  }),
];

/** runCode: a program over searchApi and callApi, for compute over many records. */
export const runCode = (scope: AgentToolScope) =>
  agentTool({
    name: 'runCode',
    description:
      'Run a JavaScript program in a sandbox that can call searchApi, callApi and readFile, to compute over many records or a whole attached file and return one JSON value. Write the body of an async function and return the result.',
    input: z.object({ code: z.string().min(1).max(20_000) }),
    execute: ({ code }, call) => runApiProgram(forCall(scope, call), code, { kind: 'any', gate }),
  });

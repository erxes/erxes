import type { WorkspaceHandle } from '~/modules/agents/workspace/workspace.service';
import { type CodeLimits, type ProgramGate, runProgram, type RunOptions } from './codeMode';
import {
  CallApiInput,
  type CallKind,
  callProcedure,
  SEARCH_LIMIT,
  SEARCH_MAX,
  searchApi,
  type ToolScope,
} from './calls';
import { WORKSPACE_PRELUDE, workspaceHost } from './documentHelpers';
import { readOwnFile } from './fileAccess';
import { refusal } from './results';

export const programLimits = (limits: CodeLimits) =>
  `readFile(id) returns { name, text, truncated } of a file you uploaded or attached: its first 2 million characters, with truncated true when there is more. The program has no network or timers, stops after ${limits.timeMs / 1000} seconds or ${limits.hostCalls} calls, and returns at most ${limits.outputChars} characters.`;

const PRELUDE = `
globalThis.searchApi = async (query, limit) => JSON.parse(await __host_searchApi(String(query), String(limit ?? '')));
globalThis.callApi = async (procedure, input) => JSON.parse(await __host_callApi(String(procedure), JSON.stringify(input ?? {})));
globalThis.readFile = async (id) => JSON.parse(await __host_readFile(String(id)));
`;

const callFromProgram = async (
  scope: ToolScope,
  kind: CallKind,
  [procedure = '', json = '{}']: string[],
) => {
  const input: unknown = JSON.parse(json);
  const parsed = CallApiInput.safeParse({ procedure, input });

  if (!parsed.success)
    return refusal('INVALID_INPUT', 'callApi takes a procedure name and an object');

  return callProcedure(scope, parsed.data.procedure, parsed.data.input, kind);
};

/**
 * Runs a program that calls `searchApi(query, limit)` and `callApi(procedure, input)` as the
 * scope's caller; with `kind` 'read', `callApi` runs only procedures that change nothing.
 * When `workspace` is supplied, also exposes `workspace.*` and `documents.*` host helpers.
 */
export const runApiProgram = (
  scope: ToolScope,
  code: string,
  {
    kind,
    gate,
    workspace,
    ...options
  }: { kind: CallKind; gate: ProgramGate; workspace?: WorkspaceHandle } & RunOptions,
) => {
  const baseHost = {
    searchApi: ([query = '', limit = '']: string[]) =>
      searchApi(scope, query, Math.min(Number(limit) || SEARCH_LIMIT, SEARCH_MAX)),
    callApi: (args: string[]) => callFromProgram(scope, kind, args),
    readFile: ([id = '']: string[]) => readOwnFile(scope, id),
  };

  return runProgram(
    {
      code,
      prelude: workspace ? `${PRELUDE}\n${WORKSPACE_PRELUDE}` : PRELUDE,
      host: workspace
        ? { ...baseHost, ...workspaceHost(scope, workspace, options.signal) }
        : baseHost,
    },
    gate,
    options,
  );
};

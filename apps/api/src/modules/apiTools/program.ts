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
import { refusal } from './results';
import { enterScope } from '@erxes/core-db';
import { decideKeyCall } from '~/http/access';
import { ownFileText } from '~/modules/assistant/fileText';

export const programLimits = (limits: CodeLimits) =>
  `readFile(id) returns { name, text, truncated } of a file you uploaded or attached: its first 2 million characters, with truncated true when there is more. The program has no network or timers, stops after ${limits.timeMs / 1000} seconds or ${limits.hostCalls} calls, and returns at most ${limits.outputChars} characters.`;

const PRELUDE = `
globalThis.searchApi = async (query, limit) => JSON.parse(await __host_searchApi(String(query), String(limit ?? '')));
globalThis.callApi = async (procedure, input) => JSON.parse(await __host_callApi(String(procedure), JSON.stringify(input ?? {})));
globalThis.readFile = async (id) => JSON.parse(await __host_readFile(String(id)));
`;

type Member = NonNullable<Awaited<ReturnType<ToolScope['caller']>>>;

export const opensFiles = (member: Member) =>
  !member.key || decideKeyCall({ ...member, key: member.key }, 'files.get').allowed;

export const readOwnFile = async (scope: ToolScope, id: string) => {
  const member = await scope.caller();

  if (!member) return refusal('FILE_UNAVAILABLE', 'No file of yours has this id');

  if (!opensFiles(member)) return refusal('DENIED', "This key's access doesn't open files");

  return enterScope(member, scope.orgId, () => ownFileText(scope.orgId, id));
};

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
 */
export const runApiProgram = (
  scope: ToolScope,
  code: string,
  { kind, gate, ...options }: { kind: CallKind; gate: ProgramGate } & RunOptions,
) =>
  runProgram(
    {
      code,
      prelude: PRELUDE,
      host: {
        searchApi: ([query = '', limit = '']) =>
          searchApi(scope, query, Math.min(Number(limit) || SEARCH_LIMIT, SEARCH_MAX)),
        callApi: (args) => callFromProgram(scope, kind, args),
        readFile: ([id = '']) => readOwnFile(scope, id),
      },
    },
    gate,
    options,
  );

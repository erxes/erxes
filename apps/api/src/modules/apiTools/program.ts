import { CODE_LIMITS, type ProgramGate, runProgram } from './codeMode';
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
import { fileText } from '~/modules/assistant/attachments';

export const PROGRAM_LIMITS = `readFile(id) returns { name, text, truncated } of a file you uploaded or attached: its first 2 million characters, with truncated true when there is more. The program has no network or timers, stops after ${CODE_LIMITS.timeMs / 1000} seconds or ${CODE_LIMITS.hostCalls} calls, and returns at most ${CODE_LIMITS.outputChars} characters.`;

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

  return enterScope(member, scope.orgId, () => fileText(scope.orgId, id));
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
  { kind, gate }: { kind: CallKind; gate: ProgramGate },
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
  );

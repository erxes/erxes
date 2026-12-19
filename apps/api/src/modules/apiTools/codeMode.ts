import { ASSISTANT_PROGRAM_FAILURES } from '@erxes/core-db/assistantEnums';
import { z } from 'zod';
import { logger } from '~/logger';
import type { HostAnswer, ProgramJob } from './codeMode.worker';
import { runWorker } from '~/lib/runWorker';
import { workerGate } from '~/lib/workers';
import { refusal } from './results';

export const CODE_LIMITS = {
  timeMs: 10_000,
  memoryBytes: 32 * 1024 * 1024,
  stackBytes: 512 * 1024,
  outputChars: 20_000,
  hostCalls: 50,
  heapMb: 64,
};

export type CodeLimits = typeof CODE_LIMITS;

export const ASSISTANT_CODE_LIMITS: CodeLimits = {
  timeMs: 180_000,
  memoryBytes: 64 * 1024 * 1024,
  stackBytes: 512 * 1024,
  outputChars: 20_000,
  hostCalls: 2_000,
  heapMb: 128,
};

const PROGRAMS_AT_ONCE = 4;

const PROGRAMS_WAITING = 8;

const ProgramResult = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    result: z.unknown(),
    truncated: z.literal(true).optional(),
    note: z.string().optional(),
    logs: z.array(z.string()).optional(),
  }),
  z.object({ ok: z.literal(false), code: z.enum(ASSISTANT_PROGRAM_FAILURES), message: z.string() }),
]);

type ProgramResult = z.infer<typeof ProgramResult>;

const FromProgram = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('call'),
    id: z.int(),
    name: z.string(),
    args: z.array(z.string()),
  }),
  z.object({ type: z.literal('done'), result: ProgramResult }),
  z.object({ type: z.literal('out-of-memory') }),
]);

export type FromProgram = z.infer<typeof FromProgram>;

type Host = Record<string, (args: string[]) => Promise<unknown>>;

export interface Program {
  code: string;
  prelude: string;
  /** The host calls, given the signal that ends the run: its time limit or the caller's stop. */
  host: (running: AbortSignal) => Host;
}

const log = logger.child({ component: 'assistant' });

/** Programs at once and waiting, for one kind of caller: the assistant's never wait on MCP's. */
export const programGate = () => workerGate(PROGRAMS_AT_ONCE, PROGRAMS_WAITING);

export type ProgramGate = ReturnType<typeof programGate>;

const BUSY = refusal(
  'CODE_MODE_BUSY',
  'Programs are running for other members; try again in a moment',
);

const STOPPED = refusal('ABORTED', 'The run was stopped');

const timedOut = (limits: CodeLimits): ProgramResult => ({
  ok: false,
  code: 'TIMEOUT',
  message: `The program ran past ${limits.timeMs / 1000} s`,
});

const OUT_OF_MEMORY: ProgramResult = {
  ok: false,
  code: 'OUT_OF_MEMORY',
  message: 'The program used more memory than allowed',
};

const FAILED: ProgramResult = { ok: false, code: 'PROGRAM_ERROR', message: 'The program failed' };

const answerCall = async (
  host: Host,
  budget: { calls: number; max: number },
  name: string,
  args: string[],
): Promise<HostAnswer['answer']> => {
  budget.calls += 1;

  if (budget.calls > budget.max) {
    return { ok: true, json: JSON.stringify(refusal('TOO_MANY_CALLS', 'Too many API calls')) };
  }

  const call = Object.hasOwn(host, name) ? host[name] : undefined;

  if (!call) return { ok: false, message: 'The call failed' };

  try {
    return { ok: true, json: JSON.stringify((await call(args)) ?? null) };
  } catch (error) {
    log.warn({ err: error, call: name }, 'code mode: a host call failed');

    return { ok: false, message: 'The call failed' };
  }
};

const conversation = (host: Host, limits: CodeLimits) => {
  const budget = { calls: 0, max: limits.hostCalls };

  return (message: unknown, reply: (message: HostAnswer) => void): ProgramResult | undefined => {
    const parsed = FromProgram.safeParse(message);

    if (!parsed.success) return FAILED;

    if (parsed.data.type === 'done') return parsed.data.result;

    if (parsed.data.type === 'out-of-memory') return OUT_OF_MEMORY;

    const { id, name, args } = parsed.data;

    void answerCall(host, budget, name, args).then((answer) => reply({ id, answer }));

    return undefined;
  };
};

export interface RunOptions {
  limits: CodeLimits;
  signal?: AbortSignal | undefined;
}

export const runProgram = async (
  { code, prelude, host }: Program,
  gate: ProgramGate,
  { limits, signal }: RunOptions,
) => {
  const deadline = () =>
    AbortSignal.any([AbortSignal.timeout(limits.timeMs), ...(signal ? [signal] : [])]);

  const granted = await gate.acquire(deadline());

  if (signal?.aborted) {
    if (granted === 'granted') gate.release();

    return STOPPED;
  }

  if (granted !== 'granted') return BUSY;

  const running = deadline();
  const calls = host(running);

  const job: ProgramJob = {
    code,
    prelude,
    hosts: Object.keys(calls),
    memoryBytes: limits.memoryBytes,
    stackBytes: limits.stackBytes,
    outputChars: limits.outputChars,
  };

  const end = await runWorker(
    'codeMode.worker',
    { data: job, heapMb: limits.heapMb, signal: running },
    conversation(calls, limits),
  ).finally(gate.release);

  if (end.ended === 'answer') return end.answer;

  if (end.ended === 'aborted') return signal?.aborted ? STOPPED : timedOut(limits);

  if (end.ended === 'busy') return BUSY;

  return end.ended === 'out-of-memory' ? OUT_OF_MEMORY : FAILED;
};

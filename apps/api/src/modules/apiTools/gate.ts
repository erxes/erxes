import type { ChangeUndo } from '@erxes/core-db';
import { logger } from '~/logger';
import type { refusal } from './results';
import { asksFirst, type Change, type Plan, planUndo } from './undo';

const log = logger.child({ component: 'assistant' });

/** What stands between an agent and the changes it makes in a chat. */
export interface ChangeGate {
  /** Why a change nobody can take back doesn't run now; null when it may. */
  ask: (change: Change) => Promise<ReturnType<typeof refusal> | null>;
  /** The change was made, with the calls that take it back. */
  made: (change: Change, undo: ChangeUndo) => Promise<void>;
}

interface Answer {
  ok: boolean;
  result?: unknown;
}

/** The change stands all the same: the member just can't undo it from the chat. */
const unplanned = (change: Change) => (error: unknown) => {
  log.error({ err: error, procedure: change.entry.name }, 'assistant: no undo for a change');

  return null;
};

const keep = async (gate: ChangeGate, change: Change, planned: ReturnType<Plan>) => {
  const undo = await planned;

  if (undo) await gate.made(change, undo);

  return null;
};

/** Runs a change a member may have to approve first, and keeps how to take it back. */
export const gated = async <A extends Answer>(
  gate: ChangeGate,
  change: Change,
  run: () => Promise<A>,
) => {
  const waits = asksFirst(change) ? await gate.ask(change) : null;

  if (waits) return waits;

  const plan = await planUndo(change).catch(unplanned(change));
  const answer = await run();

  if (answer.ok && plan) await keep(gate, change, plan(answer.result)).catch(unplanned(change));

  return answer;
};

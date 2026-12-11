import { LOYALTY_POINTS_MAX } from '@erxes/core-contract';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { callerCan } from '~/http/access';
import { fail, notAllowed } from '~/http/errors';
import { listPrograms } from '~/modules/loyalty/programs.service';
import { earn } from '~/modules/loyalty/writes.service';
import { type CoreAction, idempotencyKey, parseInput } from './context';

// Core's loyalty step: give the run's customer or company points. It acts as the member who
// turned the automation on, who gives points by hand only with loyalty.adjust. The points are an
// earn of core's, keyed by the run and the step, so a step that runs again gives them once.

const GiveInput = z.object({
  programId: z.string().trim().min(1),
  points: z.coerce.number().int().min(1).max(LOYALTY_POINTS_MAX),
});

/** Refusals a retry can't change: the step fails at once and says why. */
const FINAL = new Set(['NOT_FOUND', 'PROGRAM_ARCHIVED', 'DEDUPE_MISMATCH', 'INVALID_INPUT']);

const finalOn = (error: unknown): never => {
  if (error instanceof ORPCError && FINAL.has(String(error.code))) {
    throw fail('INVALID_STEP_INPUT', error.message);
  }

  throw error;
};

/** The member running the automation gives points as the procedures let them: loyalty.adjust. */
const checkMayGivePoints = () => {
  if (!callerCan('loyalty.adjust')) {
    throw notAllowed(
      'loyalty.adjust',
      'The member who turned this automation on can’t give loyalty points',
    );
  }
};

export const LOYALTY_ACTIONS: CoreAction[] = [
  {
    type: 'core.loyalty.give_points',
    label: 'Give loyalty points',
    description: 'Give the customer or company of the run points in a loyalty programme',
    subject: 'any',
    fields: [
      {
        key: 'programId',
        label: 'Programme',
        type: 'select',
        required: true,
        description: 'One of the loyalty programmes in Settings',
      },
      { key: 'points', label: 'Points', type: 'number', required: true },
    ],
    outputs: [
      { key: 'entryId', label: 'Loyalty entry', type: 'text' },
      { key: 'points', label: 'Points given', type: 'number' },
      { key: 'balance', label: 'Balance', type: 'number' },
    ],
    choices: async (client) => ({
      programId: (await listPrograms(client, {})).data.map((program) => ({
        value: program.id,
        label: program.name,
      })),
    }),
    run: async (ctx) => {
      if (!ctx.subject) {
        throw fail(
          'NO_SUBJECT',
          'This step needs a customer or company: the trigger event isn’t about one',
        );
      }

      checkMayGivePoints();

      const input = parseInput(ctx, GiveInput);

      const given = await earn(ctx.tx, {
        ...input,
        ownerType: ctx.subject.type,
        ownerId: ctx.subject.id,
        dedupeKey: `automation:${idempotencyKey(ctx)}`,
        note: ctx.automation.name.slice(0, 500),
      }).catch(finalOn);

      return {
        entryId: given.entry.id,
        points: given.entry.amount,
        balance: given.balance.balance,
      };
    },
  },
];

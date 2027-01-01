import {
  ASSISTANT_CHANGE_DECISIONS,
  ASSISTANT_CHANGE_EFFECTS,
} from '@erxes/core-db/assistantEnums';
import { assistantAllowances, assistantChanges } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { COMMON_ERRORS } from './errors';

/** Changes of one thread in an answer, and undone in one call. */
export const ASSISTANT_CHANGES_MAX = 500;

export const ChangeEffect = z.enum(ASSISTANT_CHANGE_EFFECTS);

export type ChangeEffect = z.infer<typeof ChangeEffect>;

/** What a change does, for the member who decides on it. */
export const ChangeFacts = z.array(z.object({ label: z.string(), value: z.string() }));

export const AssistantChange = createSelectSchema(assistantChanges, {
  id: Id,
  threadId: Id,
  facts: ChangeFacts,
  createdAt: isoDate,
})
  .pick({
    id: true,
    threadId: true,
    title: true,
    summary: true,
    effect: true,
    facts: true,
    status: true,
    createdAt: true,
  })
  .extend({
    /** Why it failed. */
    error: z.string().nullable(),
    /** It was made, and core knows the calls that take it back. */
    canUndo: z.boolean(),
  });

export type AssistantChange = z.infer<typeof AssistantChange>;

export const ChangeDecision = z.enum(ASSISTANT_CHANGE_DECISIONS);

export type ChangeDecision = z.infer<typeof ChangeDecision>;

export const AssistantAllowance = createSelectSchema(assistantAllowances, {
  id: Id,
  createdAt: isoDate,
}).pick({ id: true, action: true, label: true, createdAt: true });

export type AssistantAllowance = z.infer<typeof AssistantAllowance>;

const base = oc.errors(COMMON_ERRORS);

export const assistantChangesContract = {
  changes: base
    .route({
      method: 'GET',
      path: '/assistant/threads/{id}/changes',
      summary: 'List what an assistant thread changed',
      description: `What the assistant or AI employee changed in the thread that can be undone, and what it asked to approve, newest first: the latest ${ASSISTANT_CHANGES_MAX} of the last 30 days`,
    })
    .input(z.object({ id: Id }))
    .output(z.object({ data: z.array(AssistantChange).max(ASSISTANT_CHANGES_MAX) })),
  decideChange: base
    .route({
      method: 'POST',
      path: '/assistant/changes/{id}/decision',
      summary: 'Approve or decline a change',
      description:
        'approve runs the change as it was shown, with the rights of both the member who approves it and the AI employee; always also lets the same kind of change run for the member without asking; decline drops it. 403 NOT_ALLOWED when it was decided already',
    })
    .input(z.object({ id: Id, decision: ChangeDecision }))
    .output(AssistantChange),
  undoChanges: base
    .route({
      method: 'POST',
      path: '/assistant/threads/{id}/changes/undo',
      summary: 'Undo changes of an assistant thread',
      description:
        'Takes the changes back with the rights of the member who asks, latest first. One whose record someone changed since stays as it is and comes back in failed with the reason',
    })
    .input(z.object({ id: Id, changeIds: z.array(Id).min(1).max(ASSISTANT_CHANGES_MAX) }))
    .output(
      z.object({
        undone: z.int(),
        failed: z.array(z.object({ id: Id, reason: z.string() })),
      }),
    ),
  allowances: base
    .route({
      method: 'GET',
      path: '/assistant/allowances',
      summary: 'List what may run without asking',
      description:
        'What you let your assistant do without asking, or with agentId (its user id) an AI employee when it works for you',
    })
    .input(z.object({ agentId: Id.optional() }))
    .output(z.object({ data: z.array(AssistantAllowance) })),
  removeAllowance: base
    .route({
      method: 'DELETE',
      path: '/assistant/allowances/{id}',
      summary: 'Ask again before a kind of change',
      description: 'The agent asks you again before it makes this kind of change',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
};

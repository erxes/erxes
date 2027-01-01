import { AGENT_ESCALATION_STATUSES, ASSISTANT_WORK_STATUSES } from '@erxes/core-db/assistantEnums';
import { ChangeEffect, ChangeFacts } from './assistantChanges';
import { PERMISSION_LACKING } from '@erxes/core-db/enums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { CursorQuery, cursorPageOf, Id, isoDate, QueryBoolean } from './common';
import { COMMON_ERRORS } from './errors';
import { PermissionAction } from './roles';
import { TimelineTarget } from './timelines';

export const AssistantWorkQuestion = z.object({
  text: z.string().trim().min(1).max(500),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
  permission: PermissionAction.optional(),
  /** It asks to approve a change: the first option approves it, the second always, the last declines. */
  approval: z.object({ changeId: Id, effect: ChangeEffect, facts: ChangeFacts }).optional(),
});

/**
 * Who holds a permission the work was refused for the member who gave it: they share an answer
 * the work goes on with, or decline. `sharedText` and `note` reach only the asker and holders.
 */
export const AgentEscalation = z.object({
  id: Id,
  permission: z.string(),
  question: z.string(),
  status: z.enum(AGENT_ESCALATION_STATUSES),
  askerId: Id,
  decidedBy: Id.nullable(),
  decidedAt: isoDate().nullable(),
  sharedText: z.string().nullable(),
  note: z.string().nullable(),
  expiresAt: isoDate(),
  canDecide: z.boolean(),
});

export type AgentEscalation = z.infer<typeof AgentEscalation>;

export const AssistantWork = z.object({
  id: Id,
  recordType: z.string(),
  recordId: z.string(),
  status: z.enum(ASSISTANT_WORK_STATUSES),
  steps: z.array(
    z.object({ title: z.string(), done: z.boolean(), skipped: z.boolean().optional() }),
  ),
  question: AssistantWorkQuestion.nullable(),
  canAnswer: z.boolean(),
  result: z.string().nullable(),
  hidden: z.boolean(),
  denied: z.object({ permission: z.string(), lacking: z.enum(PERMISSION_LACKING) }).nullable(),
  agentId: Id,
  askedBy: Id,
  /** What the AI employee did is there: `assistant.changes` lists what its giver can undo. */
  threadId: Id,
  answeredBy: Id.nullable(),
  /** The member who gave it may ask who holds the permission it was refused for them. */
  canEscalate: z.boolean(),
  escalation: AgentEscalation.nullable(),
  updatedAt: isoDate(),
});

export type AssistantWork = z.infer<typeof AssistantWork>;

/** A work in the list of the member who gave it: the record and the AI employee by name. */
export const AssistantWorkGiven = AssistantWork.extend({
  recordName: z.string().nullable(),
  link: z.string().nullable(),
  agentName: z.string(),
});

export type AssistantWorkGiven = z.infer<typeof AssistantWorkGiven>;

/** Comma-separated statuses in a query string (`?status=working,needs_you`). */
const WorkStatusList = z
  .string()
  .max(100)
  .transform((value) => value.split(',').map((status) => status.trim()))
  .pipe(z.array(z.enum(ASSISTANT_WORK_STATUSES)));

export const GivenWorksQuery = CursorQuery.extend({
  status: WorkStatusList.optional(),
  inbox: QueryBoolean.optional(),
});

export type GivenWorksQuery = z.infer<typeof GivenWorksQuery>;

const RecordRef = z.object({ recordType: TimelineTarget, recordId: Id });

export const GiveWorkInput = RecordRef.extend({
  agentId: Id,
  note: z.string().trim().min(1).max(2000),
});

export type GiveWorkInput = z.infer<typeof GiveWorkInput>;

export const AnswerWorkInput = z.object({
  id: Id,
  option: z.string().trim().min(1).max(2000),
  /** The change the question they saw asks to approve. */
  changeId: Id.optional(),
});

export type AnswerWorkInput = z.infer<typeof AnswerWorkInput>;

const base = oc.errors(COMMON_ERRORS);

export const assistantWorksContract = {
  given: base
    .route({
      method: 'GET',
      path: '/assistant/works/given',
      summary: 'What AI employees do for the member',
      description:
        "Every work the caller gave an AI employee by assigning it a record, latest change first: what waits for an answer, what runs and what ended, each with the record's name and link. Only the caller's own. status keeps the works in one of the statuses given, separated by commas; inbox leaves out those the caller reviewed or snoozed",
    })
    .input(GivenWorksQuery)
    .output(cursorPageOf(AssistantWorkGiven)),
  give: base
    .route({
      method: 'POST',
      path: '/assistant/works',
      summary: 'Give an AI employee work on a record',
      description:
        'The AI employee (agentId, its team member id) works on what the note asks, on a customer, company or plugin record the caller sees; they hear when it needs them or ends. 403 NOT_ALLOWED when the record has other work going on',
    })
    .input(GiveWorkInput)
    .output(AssistantWork),
  get: base
    .route({
      method: 'GET',
      path: '/assistant/works',
      summary: 'What an AI employee does on a record',
      description:
        'The latest work of an AI employee on a record it was assigned, with its latest request to who holds a permission, or null. The caller must see the record',
    })
    .input(RecordRef)
    .output(AssistantWork.nullable()),
  answer: base
    .route({
      method: 'POST',
      path: '/assistant/works/{id}/answer',
      summary: 'Answer an AI employee',
      description:
        "Pick one of the options of its question, or answer in your own words. Members whose role allows the question's permission answer; the work goes on with their rights. A question that asks to approve a change takes its `changeId`: 403 NOT_ALLOWED when the work asks something else by now, or the change is still being made",
    })
    .input(AnswerWorkInput)
    .output(AssistantWork),
  review: base
    .route({
      method: 'POST',
      path: '/assistant/works/{id}/review',
      summary: 'Accept or dismiss a work that ended',
      description:
        'Takes a work the caller gave out of their inbox, once it ended. 403 NOT_ALLOWED while it goes on',
    })
    .input(z.object({ id: Id }))
    .output(AssistantWork),
  snooze: base
    .route({
      method: 'POST',
      path: '/assistant/works/{id}/snooze',
      summary: 'Snooze a work',
      description:
        'Takes a work the caller gave out of their inbox until then, when they are told of it again; sooner when the work changes. 400 INVALID_INPUT for a time that passed',
    })
    .input(z.object({ id: Id, until: z.iso.datetime() }))
    .output(AssistantWork),
  redo: base
    .route({
      method: 'POST',
      path: '/assistant/works/{id}/redo',
      summary: 'Send a work back',
      description:
        'The AI employee goes on with a work the caller gave, once it ended, with what the note says to do differently. 403 NOT_ALLOWED while it goes on, or when the record has other work going on',
    })
    .input(z.object({ id: Id, note: z.string().trim().min(1).max(2000).optional() }))
    .output(AssistantWork),
  stop: base
    .route({
      method: 'POST',
      path: '/assistant/works/stop',
      summary: 'Stop an AI employee on a record',
      description:
        'Stops its open work on the record. Members who see the record. Assigning the record to someone else stops it too',
    })
    .input(RecordRef)
    .output(z.object({ stopped: z.boolean() })),
  escalate: base
    .route({
      method: 'POST',
      path: '/assistant/works/{id}/escalate',
      summary: 'Ask who holds what the AI employee was refused',
      description:
        "Only the member who gave the work, once it couldn't finish because their role lacks a permission: every active member who holds it hears, once per work and permission. 403 NOT_ALLOWED: not theirs, not refused for them, or nobody holds it",
    })
    .input(z.object({ id: Id }))
    .output(AssistantWork),
  share: base
    .route({
      method: 'POST',
      path: '/assistant/escalations/{id}/share',
      summary: 'Share an answer with who asked',
      description:
        'A member who holds the permission answers an open request: the work goes on with this text, and only the asker and holders read it. 403 NOT_ALLOWED: lacking the permission, or it was already decided or expired',
    })
    .input(z.object({ id: Id, text: z.string().trim().min(1).max(4000) }))
    .output(AssistantWork),
  decline: base
    .route({
      method: 'POST',
      path: '/assistant/escalations/{id}/decline',
      summary: 'Decline a request',
      description:
        'A member who holds the permission declines an open request with a note for the asker; the work stays as it ended. 403 NOT_ALLOWED: lacking the permission, or it was already decided or expired',
    })
    .input(z.object({ id: Id, note: z.string().trim().min(1).max(1000) }))
    .output(AssistantWork),
};

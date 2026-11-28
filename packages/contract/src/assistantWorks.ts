import { ASSISTANT_WORK_STATUSES } from '@erxes/core-db/assistantEnums';
import { PERMISSION_LACKING } from '@erxes/core-db/enums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id, isoDate } from './common';
import { COMMON_ERRORS } from './errors';
import { PermissionAction } from './roles';
import { TimelineTarget } from './timelines';

export const AssistantWorkQuestion = z.object({
  text: z.string().trim().min(1).max(500),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
  permission: PermissionAction.optional(),
});

export const AssistantWork = z.object({
  id: Id,
  recordType: z.string(),
  recordId: z.string(),
  status: z.enum(ASSISTANT_WORK_STATUSES),
  steps: z.array(z.object({ title: z.string(), done: z.boolean() })),
  question: AssistantWorkQuestion.nullable(),
  canAnswer: z.boolean(),
  result: z.string().nullable(),
  hidden: z.boolean(),
  denied: z.object({ permission: z.string(), lacking: z.enum(PERMISSION_LACKING) }).nullable(),
  agentId: Id,
  askedBy: Id,
  answeredBy: Id.nullable(),
  threadId: Id.nullable(),
  updatedAt: isoDate(),
});

export type AssistantWork = z.infer<typeof AssistantWork>;

const RecordRef = z.object({ recordType: TimelineTarget, recordId: Id });

const base = oc.errors(COMMON_ERRORS);

export const assistantWorksContract = {
  get: base
    .route({
      method: 'GET',
      path: '/assistant/works',
      summary: 'What the org assistant does on a record',
      description:
        'The latest work of the org assistant on a record it was assigned, or null. The caller must see the record',
    })
    .input(RecordRef)
    .output(AssistantWork.nullable()),
  answer: base
    .route({
      method: 'POST',
      path: '/assistant/works/{id}/answer',
      summary: 'Answer the org assistant',
      description:
        "Pick one of the options of its question. Members whose role allows the question's permission answer; the work goes on with their rights",
    })
    .input(z.object({ id: Id, option: z.string().trim().min(1).max(80) }))
    .output(AssistantWork),
  stop: base
    .route({
      method: 'POST',
      path: '/assistant/works/stop',
      summary: 'Stop the org assistant on a record',
      description:
        'Stops its open work on the record. Members who see the record; a plugin on its own record types, when it unassigns the org assistant',
    })
    .input(RecordRef)
    .output(z.object({ stopped: z.boolean() })),
};

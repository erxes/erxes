import {
  ASSISTANT_ARTIFACT_FORMATS,
  ASSISTANT_DOCUMENT_TYPES,
  ASSISTANT_IMAGE_TYPES,
  ASSISTANT_PAGE_ACTION_KINDS,
  ASSISTANT_PLAN_STATUSES,
  ASSISTANT_TEXT_TYPES,
  ASSISTANT_TOUR_ADVANCES,
  ASSISTANT_WRITTEN_FORMATS,
} from '@erxes/core-db/assistantEnums';
import { z } from 'zod';
import { Id } from './common';
import {
  AssistantMentions,
  AssistantPage,
  AssistantPageFieldName,
  AssistantPageLabel,
  AssistantPagePath,
} from './records';

export const ASSISTANT_FILES_MAX = 5;

export const ASSISTANT_SELECTIONS_MAX = 3;

const ASSISTANT_IMAGE_MAX_MB = 4;

const ASSISTANT_FILE_MAX_MB = 10;

export const ASSISTANT_SELECTION_TEXT_MAX = 8000;

export const ASSISTANT_TEXT_MAX = 30_000;

export const ASSISTANT_ARTIFACT_MAX_CHARS = 200_000;

export const AssistantPlanStepStatus = z.enum(ASSISTANT_PLAN_STATUSES);

export type AssistantPlanStepStatus = z.infer<typeof AssistantPlanStepStatus>;

export const AssistantImageType = z.enum(ASSISTANT_IMAGE_TYPES);

export type AssistantImageType = z.infer<typeof AssistantImageType>;

export const AssistantDocumentType = z.enum(ASSISTANT_DOCUMENT_TYPES);

export type AssistantDocumentType = z.infer<typeof AssistantDocumentType>;

const AssistantTextType = z.enum(ASSISTANT_TEXT_TYPES);

export const AssistantFileType = z.union([
  AssistantImageType,
  AssistantDocumentType,
  AssistantTextType,
]);

export type AssistantFileType = z.infer<typeof AssistantFileType>;

export const ASSISTANT_FILE_TYPES: readonly AssistantFileType[] = [
  ...ASSISTANT_IMAGE_TYPES,
  ...ASSISTANT_DOCUMENT_TYPES,
  ...ASSISTANT_TEXT_TYPES,
];

export const assistantFileLimitMb = (contentType: string) =>
  AssistantImageType.safeParse(contentType).success
    ? ASSISTANT_IMAGE_MAX_MB
    : ASSISTANT_FILE_MAX_MB;

export const AssistantAttachment = z.object({
  id: Id,
  name: z.string().trim().min(1).max(255),
  contentType: z.string().max(255),
  size: z.int().min(0),
});

export type AssistantAttachment = z.infer<typeof AssistantAttachment>;

export const AssistantFiles = z.object({
  files: z
    .array(AssistantAttachment)
    .min(1)
    .max(ASSISTANT_FILES_MAX)
    .refine((files) => new Set(files.map(({ id }) => id)).size === files.length, 'each file once'),
});

export type AssistantFiles = z.infer<typeof AssistantFiles>;

export const AssistantSelection = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  title: z.string().trim().min(1).max(80),
  path: AssistantPagePath,
  text: z.string().max(ASSISTANT_SELECTION_TEXT_MAX),
  width: z.int().min(1).max(100_000),
  height: z.int().min(1).max(100_000),
  snapshot: Id,
});

export type AssistantSelection = z.infer<typeof AssistantSelection>;

export const AssistantSelections = z.object({
  selections: z
    .array(AssistantSelection)
    .min(1)
    .max(ASSISTANT_SELECTIONS_MAX)
    .refine(
      (items) =>
        new Set(items.map(({ id }) => id)).size === items.length &&
        new Set(items.map(({ snapshot }) => snapshot)).size === items.length,
      'each selection and snapshot once',
    ),
});

export type AssistantSelections = z.infer<typeof AssistantSelections>;

const ASSISTANT_ACTION_CONTEXT_MAX = 8000;

export const AssistantAction = z.object({
  surfaceId: z.string().min(1).max(128),
  name: z.string().min(1).max(128),
  context: z
    .record(z.string(), z.unknown())
    .refine(
      (context) => JSON.stringify(context).length <= ASSISTANT_ACTION_CONTEXT_MAX,
      'too many values',
    ),
});

export type AssistantAction = z.infer<typeof AssistantAction>;

export const AssistantAutomation = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(200),
});

export type AssistantAutomation = z.infer<typeof AssistantAutomation>;

/**
 * Who wrote a message in a chat the team shares (`data-sender`). Core adds it, so it is not one of
 * `ASSISTANT_DATA_PARTS`: a message that arrives with one is refused.
 */
export const AssistantSender = z.object({
  id: Id,
  name: z.string(),
  email: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});

export type AssistantSender = z.infer<typeof AssistantSender>;

/**
 * The team chat's message an AI employee answers in the thread behind a direct chat (`data-chat`),
 * so the chat shows its steps under that message. Core adds it too.
 */
export const AssistantChatMessage = z.object({ messageId: Id });

export type AssistantChatMessage = z.infer<typeof AssistantChatMessage>;

export const ASSISTANT_DATA_PARTS = {
  mentions: AssistantMentions,
  page: AssistantPage,
  files: AssistantFiles,
  selections: AssistantSelections,
  action: AssistantAction,
};

export const AssistantArtifactFormat = z.enum(ASSISTANT_ARTIFACT_FORMATS);

export type AssistantArtifactFormat = z.infer<typeof AssistantArtifactFormat>;

/** The formats the assistant writes: a file in `html` is one an older chat holds. */
export const AssistantWrittenFormat = z.enum(ASSISTANT_WRITTEN_FORMATS);

export const AssistantArtifact = z.object({
  format: AssistantArtifactFormat,
  title: z.string().trim().min(1).max(100),
  /** What it holds, in a line; one an older chat made has none. */
  description: z.string().trim().min(1).max(160).optional(),
  filename: z.string().min(1).max(128),
  content: z.string().min(1).max(ASSISTANT_ARTIFACT_MAX_CHARS),
});

export type AssistantArtifact = z.infer<typeof AssistantArtifact>;

const ASSISTANT_FILL_MAX = 30;

const ASSISTANT_TOUR_STEPS_MAX = 8;

const FillValue = z.union([z.string().max(10_000), z.number(), z.boolean(), z.null()]);

const PageNote = z.string().trim().min(1).max(200);

const hasTarget = (target: { row?: string; label?: string }) => Boolean(target.row ?? target.label);

export const AssistantTourStep = z
  .object({
    path: AssistantPagePath.optional(),
    row: Id.optional(),
    label: AssistantPageLabel.optional(),
    title: z.string().trim().min(1).max(100),
    note: PageNote.optional(),
    advance: z.enum(ASSISTANT_TOUR_ADVANCES).optional(),
  })
  .refine(hasTarget, 'a step needs a row or label');

export type AssistantTourStep = z.infer<typeof AssistantTourStep>;

export const AssistantPageAction = z
  .object({
    kind: z.enum(ASSISTANT_PAGE_ACTION_KINDS),
    title: z.string().trim().min(1).max(100),
    path: AssistantPagePath,
    row: Id.optional(),
    label: AssistantPageLabel.optional(),
    values: z
      .record(AssistantPageFieldName, FillValue)
      .refine((values) => Object.keys(values).length <= ASSISTANT_FILL_MAX, 'too many fields')
      .optional(),
    note: PageNote.optional(),
    steps: z.array(AssistantTourStep).min(1).max(ASSISTANT_TOUR_STEPS_MAX).optional(),
  })
  .refine((action) => action.kind !== 'point' || hasTarget(action), 'point needs a row or label')
  .refine(
    (action) => action.kind !== 'fill' || Object.keys(action.values ?? {}).length > 0,
    'fill needs values',
  )
  .refine((action) => action.kind !== 'tour' || Boolean(action.steps?.length), 'tour needs steps');

export type AssistantPageAction = z.infer<typeof AssistantPageAction>;

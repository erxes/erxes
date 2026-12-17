import { LANGUAGES } from '@erxes/core-db/enums';
import { publishedArtifacts } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { ASSISTANT_ARTIFACT_MAX_CHARS, AssistantArtifact } from './assistantParts';
import { CursorQuery, cursorPageOf, Id, isoDate } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

/** A report's HTML as the member publishes it: the artifact's limit, with room for the record names it shows. */
export const ASSISTANT_PUBLISH_MAX_CHARS = ASSISTANT_ARTIFACT_MAX_CHARS + 56_000;

/** The largest published page core stores, after it is cleaned and wrapped. */
export const ASSISTANT_PUBLISHED_MAX_MB = 2;

export const PublishedArtifact = createSelectSchema(publishedArtifacts, {
  id: Id,
  createdAt: isoDate,
  updatedAt: isoDate,
})
  .pick({
    id: true,
    slug: true,
    fileId: true,
    title: true,
    threadId: true,
    artifactKey: true,
    createdBy: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    /** Where anyone opens the page: `/core/v1/artifacts/<slug>`, on ARTIFACTS_PUBLIC_URL when set. */
    url: z.string(),
  });

export type PublishedArtifact = z.infer<typeof PublishedArtifact>;

const PublishFields = createUpdateSchema(publishedArtifacts, {
  title: (title) => title.trim().min(1).max(100),
  threadId: Id.optional(),
  artifactKey: z.string().trim().min(1).max(128).optional(),
}).pick({ title: true, threadId: true, artifactKey: true });

export const PublishArtifactInput = PublishFields.required({ title: true })
  .extend({
    content: z.string().trim().min(1).max(ASSISTANT_PUBLISH_MAX_CHARS),
    filename: AssistantArtifact.shape.filename.optional(),
    /** The language the member reads the report in; the page names it, so a screen reader does too. English when left out. */
    language: z.enum(LANGUAGES).optional(),
  })
  .refine(
    (input) => input.artifactKey === undefined || input.threadId !== undefined,
    'artifactKey needs a threadId',
  );

const { REQUEST_TOO_LARGE } = ERRORS;

const base = oc.errors({ ...COMMON_ERRORS, REQUEST_TOO_LARGE });

/** HTML reports from the assistant, published as static pages anyone with the link opens. */
export const assistantArtifactsContract = {
  publishArtifact: base
    .route({
      method: 'POST',
      path: '/assistant/artifacts',
      successStatus: 201,
      summary: 'Publish an HTML report',
      description:
        'Store an HTML report as a static page anyone with its link can open: scripts, forms, event handlers and outside resources are removed, links open in a new tab. The link is unguessable and works until the report is unpublished. A report already published from the same chat and artifactKey answers with its existing link. 404 when threadId is not one of your conversations, 413 REQUEST_TOO_LARGE when the page is over 2 MB',
    })
    .input(PublishArtifactInput)
    .output(PublishedArtifact),
  listPublishedArtifacts: base
    .route({
      method: 'GET',
      path: '/assistant/artifacts',
      summary: 'List published reports',
      description:
        'Reports you published, newest first; members who moderate files or manage the assistant see the whole organisation’s. threadId keeps those published from one conversation',
    })
    .input(CursorQuery.extend({ threadId: Id.optional() }))
    .output(cursorPageOf(PublishedArtifact)),
  unpublishArtifact: base
    .route({
      method: 'DELETE',
      path: '/assistant/artifacts/{id}',
      summary: 'Unpublish a report',
      description:
        'Take a published report down: its link answers 404 and its file is deleted. The member who published it may, and so may members who moderate files or manage the assistant (403 for anyone else)',
    })
    .input(z.object({ id: Id }))
    .output(z.object({ ok: z.literal(true) })),
};

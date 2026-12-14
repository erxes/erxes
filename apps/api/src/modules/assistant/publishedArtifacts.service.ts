import {
  ASSISTANT_PUBLISHED_MAX_MB,
  CORE_API_PREFIX,
  type CursorQuery,
  type PublishArtifactInput,
} from '@erxes/core-contract';
import { caller, type Db, newId, publishedArtifacts, requestOrgId, withOrg } from '@erxes/core-db';
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { config } from '~/config';
import { callerCan } from '~/http/access';
import { fail, notFound } from '~/http/errors';
import { randomToken } from '~/lib/crypto';
import { keysetPage } from '~/lib/keyset';
import { recordAudit } from '~/modules/audit/audit.service';
import { discardFile, storeServerFile } from '~/modules/files/files.service';
import { publishedPage } from './artifactHtml';
import { findThread } from './threads.service';
import { artifactFileName } from './tools/createArtifact';

type PublishInput = z.infer<typeof PublishArtifactInput>;

type PublishedRow = typeof publishedArtifacts.$inferSelect;

/** The `source` of a published report's file in `core_files`. */
export const ARTIFACT_FILE_SOURCE = 'assistant_artifact';

/** A published report with the address anyone opens it at. */
const withUrl = {
  ...getTableColumns(publishedArtifacts),
  url: sql<string>`${`${config.assistant.artifactsUrl}${CORE_API_PREFIX}/artifacts/`} || ${publishedArtifacts.slug}`.as(
    'url',
  ),
};

/** Members who moderate files or manage the assistant see and unpublish every report. */
const moderatesReports = () => callerCan('files.moderate') || callerCan('assistant.manage');

/** Who published a report may unpublish it, and so may those who moderate reports. */
const assertCanUnpublish = (row: PublishedRow) => {
  if (row.createdBy !== caller('user').userId && !moderatesReports()) {
    throw fail(
      'NOT_ALLOWED',
      'Only who published this report, or someone who moderates files, can unpublish it',
    );
  }
};

const publishedFrom = async (client: Db, threadId: string, artifactKey: string) => {
  const [row] = await client
    .select(withUrl)
    .from(publishedArtifacts)
    .where(
      and(
        eq(publishedArtifacts.threadId, threadId),
        eq(publishedArtifacts.artifactKey, artifactKey),
      ),
    )
    .limit(1);

  return row;
};

/** The page as stored: cleaned and wrapped, refused when it reads differently each time or is too big. */
const pageOf = (input: PublishInput) => {
  const page = publishedPage(input.title, input.content, input.language);

  if (page === null) {
    throw fail('INVALID_INPUT', 'The report’s HTML could not be cleaned for publishing', {
      issues: [{ path: ['content'], message: 'The HTML reads differently each time it is parsed' }],
    });
  }

  const body = Buffer.from(page, 'utf8');

  if (body.length > ASSISTANT_PUBLISHED_MAX_MB * 1024 * 1024) {
    throw fail('REQUEST_TOO_LARGE', `The published page is over ${ASSISTANT_PUBLISHED_MAX_MB} MB`, {
      maxSizeMb: ASSISTANT_PUBLISHED_MAX_MB,
    });
  }

  return body;
};

const recordPublished = async (client: Db, input: PublishInput, fileId: string) => {
  const { threadId, artifactKey } = input;

  const [row] = await client
    .insert(publishedArtifacts)
    .values({
      id: newId(),
      slug: randomToken(24),
      fileId,
      title: input.title,
      threadId,
      artifactKey,
      createdBy: caller('user').userId,
    })
    .onConflictDoNothing({
      target: [
        publishedArtifacts.orgId,
        publishedArtifacts.threadId,
        publishedArtifacts.artifactKey,
      ],
    })
    .returning(withUrl);

  if (row) {
    await recordAudit(client, {
      action: 'artifact.published',
      targetType: 'artifact',
      targetId: row.id,
      targetLabel: row.title,
      metadata: { fileId, threadId: threadId ?? null },
    });

    return row;
  }

  // Published from the same chat meanwhile: that one answers, and this copy goes.
  await discardFile(client, fileId);

  const published = threadId && artifactKey && (await publishedFrom(client, threadId, artifactKey));

  if (!published) throw new Error('A published report was not returned');

  return published;
};

/**
 * Publishes a report: its HTML is cleaned, wrapped as a page and stored as a file of the
 * organisation (never public: only `/core/v1/artifacts/<slug>` serves it, with its own headers).
 * The bytes are written between two short scopes, outside any transaction.
 */
export const publishArtifact = async (input: PublishInput) => {
  const orgId = requestOrgId();
  const { threadId, artifactKey } = input;

  const existing = await withOrg(orgId, async (tx) => {
    // Only from the member's own conversation.
    if (threadId) await findThread(tx, threadId);

    return threadId && artifactKey ? publishedFrom(tx, threadId, artifactKey) : undefined;
  });

  if (existing) return existing;

  const file = await storeServerFile(orgId, {
    name: artifactFileName({ title: input.filename ?? input.title, format: 'html' }),
    contentType: 'text/html',
    body: pageOf(input),
    source: ARTIFACT_FILE_SOURCE,
  });

  return withOrg(orgId, (tx) => recordPublished(tx, input, file.id));
};

/** The member's published reports, or the organisation's for those who moderate them; newest first. */
export const listPublishedArtifacts = (client: Db, query: CursorQuery & { threadId?: string }) =>
  keysetPage(
    client,
    {
      table: publishedArtifacts,
      id: publishedArtifacts.id,
      createdAt: publishedArtifacts.createdAt,
      scope: moderatesReports()
        ? undefined
        : eq(publishedArtifacts.createdBy, caller('user').userId),
    },
    query.threadId ? eq(publishedArtifacts.threadId, query.threadId) : undefined,
    query,
    (where, orderBy, limit) =>
      client
        .select(withUrl)
        .from(publishedArtifacts)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );

/** Takes a report down: the row goes at once, so its link answers 404, and the file is deleted. */
export const unpublishArtifact = async (client: Db, id: string) => {
  const [row] = await client
    .select()
    .from(publishedArtifacts)
    .where(eq(publishedArtifacts.id, id))
    .limit(1);

  if (!row) throw notFound('Published report');

  assertCanUnpublish(row);

  await client.delete(publishedArtifacts).where(eq(publishedArtifacts.id, id));
  await discardFile(client, row.fileId);

  await recordAudit(client, {
    action: 'artifact.unpublished',
    targetType: 'artifact',
    targetId: row.id,
    targetLabel: row.title,
    metadata: { fileId: row.fileId },
  });

  return { ok: true as const };
};

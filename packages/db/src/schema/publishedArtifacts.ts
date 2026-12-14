import { sql } from 'drizzle-orm';
import { check, foreignKey, index, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { orgIdColumn, pgTable } from '../table';
import { assistantThreads } from './assistant';
import { createdAt, updatedAt } from './common';
import { organizations } from './organizations';
import { files } from './platform';
import { users } from './users';

/**
 * An HTML report from the assistant, published as a static page anyone with its link opens:
 * `/core/v1/artifacts/<slug>`. The page is a file in `core_files` (never public), so it goes
 * with the file; unpublishing deletes the row and the file.
 */
export const publishedArtifacts = pgTable(
  'published_artifacts',
  {
    id: text().primaryKey(),
    orgId: orgIdColumn(),
    /** The link's secret part: 24 random bytes, base64url. */
    slug: text().notNull(),
    fileId: text().notNull(),
    title: text().notNull(),
    threadId: text(),
    /** The artifact's key in its chat (the tool call that made it), so the chat shows its link. */
    artifactKey: text(),
    createdBy: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('core_published_artifacts_slug_key').on(table.slug),
    uniqueIndex('core_published_artifacts_file_id_key').on(table.fileId),
    // Also serves a chat's list: it leads with (org_id, thread_id).
    uniqueIndex('core_published_artifacts_artifact_key').on(
      table.orgId,
      table.threadId,
      table.artifactKey,
    ),
    index('core_published_artifacts_org_created_idx').on(
      table.orgId,
      table.createdAt.desc(),
      table.id.desc(),
    ),
    check('core_published_artifacts_slug_check', sql`${table.slug} ~ '^[A-Za-z0-9_-]{32}$'`),
    foreignKey({
      columns: [table.fileId],
      foreignColumns: [files.id],
      name: 'core_published_artifacts_file_id_fkey',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [assistantThreads.id],
      name: 'core_published_artifacts_thread_id_fkey',
    }).onDelete('set null'),
    foreignKey({
      columns: [table.createdBy],
      foreignColumns: [users.id],
      name: 'core_published_artifacts_created_by_fkey',
    }),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organizations.id],
      name: 'core_published_artifacts_org_id_fkey',
    }).onDelete('cascade'),
  ],
);

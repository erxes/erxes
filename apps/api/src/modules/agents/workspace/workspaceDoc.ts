import { apply } from '@earendil-works/chord/delta';
import { defineDoc } from '@earendil-works/pi-durable';
import { type Db, schema } from '@erxes/core-db';
import { and, asc, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { inOrder } from '~/lib/sequence';
import { BaseText, encodeIndexed, OpsText } from '~/modules/agents/durable/records';
import { discardFile } from '~/modules/files/files.service';

export const WORKSPACE_FILES = { source: 'assistant-workspace', days: 30 };

export const WORKSPACE_LIMITS = {
  maxFiles: 100,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 50 * 1024 * 1024,
  maxBase64ReadBytes: 5 * 1024 * 1024,
};

export type WorkspaceEntry = {
  fileId: string;
  contentType: string;
  size: number;
  updatedAt: string;
  summary: string | null;
};

export type WorkspaceState = {
  files: Record<string, WorkspaceEntry>;
};

const WORKSPACE_KIND = 'erxes.workspace';

const CHECKPOINT_EVERY_DELTAS = 20;

export const WorkspaceDoc = defineDoc<WorkspaceState>({
  kind: WORKSPACE_KIND,
  version: 1,
  scope: 'session',
  initial: () => ({ files: {} }),
  checkpointWhen: (_value, _ops, info) => info.deltasSinceBase >= CHECKPOINT_EVERY_DELTAS,
});

const CONTENT_TYPES: Record<string, string> = {
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.html': 'text/html',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const hasControlChar = (value: string) => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);

    if (code < 32 || code === 127) return true;
  }

  return false;
};

const PATH_MAX_CHARS = 200;

const PATH_MAX_SEGMENTS = 8;

export const normalizeWorkspacePath = (raw: string): string | null => {
  if (
    !raw ||
    raw.length > PATH_MAX_CHARS ||
    raw.startsWith('/') ||
    raw.endsWith('/') ||
    raw.includes('\\') ||
    raw.includes('//') ||
    hasControlChar(raw)
  ) {
    return null;
  }

  const segments = raw.split('/');

  if (segments.length > PATH_MAX_SEGMENTS) return null;

  for (const segment of segments) {
    if (
      !segment ||
      segment === '.' ||
      segment === '..' ||
      segment === '__proto__' ||
      segment.includes(':') ||
      segment.trim() !== segment
    ) {
      return null;
    }
  }

  return segments.join('/');
};

export const inferContentType = (path: string) => {
  const dot = path.lastIndexOf('.');
  const extension = dot === -1 ? '' : path.slice(dot).toLowerCase();

  return CONTENT_TYPES[extension] ?? 'application/octet-stream';
};

export const workspaceFileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export const workspaceDownloadPath = (fileId: string) =>
  `/core/v1/files/${fileId}/download?download=1`;

export const INVALID_WORKSPACE_PATH =
  'Use a relative path like "analysis/sales.csv" (no leading slash, no "..", at most 8 folders and 200 chars)';

const SAFE_MIME = /^[a-z0-9][a-z0-9.+_-]*\/[a-z0-9][a-z0-9.+_-]*$/;

export const normalizeWorkspaceMime = (raw: string) => {
  const [base = ''] = raw.trim().toLowerCase().split(';');
  const trimmed = base.trim();

  return trimmed.length <= 128 && SAFE_MIME.test(trimmed) ? trimmed : null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The cleanup deletes a file this old (`WORKSPACE_FILES.days`), so its entry counts as gone. */
export const isExpired = ({ updatedAt }: Pick<WorkspaceEntry, 'updatedAt'>) =>
  Date.parse(updatedAt) < Date.now() - WORKSPACE_FILES.days * DAY_MS;

/** The file at a path; a path such as `constructor` never finds what every object inherits. */
export const entryAt = (files: Readonly<Record<string, WorkspaceEntry>>, path: string) => {
  const entry = Object.hasOwn(files, path) ? files[path] : undefined;

  return entry && !isExpired(entry) ? entry : undefined;
};

const totalBytes = (files: Readonly<Record<string, WorkspaceEntry>>, replacingPath?: string) =>
  Object.entries(files).reduce(
    (sum, [path, entry]) => (path === replacingPath || isExpired(entry) ? sum : sum + entry.size),
    0,
  );

export const workspaceQuotaError = (
  files: Readonly<Record<string, WorkspaceEntry>>,
  path: string,
  size: number,
) => {
  const others = Object.entries(files).filter(([at, entry]) => at !== path && !isExpired(entry));
  const count = others.length + 1;

  if (count > WORKSPACE_LIMITS.maxFiles) {
    return `The workspace holds at most ${WORKSPACE_LIMITS.maxFiles} files; delete one first`;
  }

  if (totalBytes(files, path) + size > WORKSPACE_LIMITS.maxTotalBytes) {
    const maxMb = Math.round(WORKSPACE_LIMITS.maxTotalBytes / (1024 * 1024));

    return `The workspace holds at most ${maxMb} MB total; delete old files first`;
  }

  return null;
};

const StoredWorkspace = z.object({
  files: z.record(z.string(), z.object({ fileId: z.string() })),
});

const { agentDocuments: documents, agentDocumentRevisions: revisions } = schema;

/** Marks every file referenced by a storage's workspace manifest as `deleting`. */
export const discardWorkspaceFiles = async (client: Db, storageKey: string) => {
  await client.execute(sql`select set_config('pi.storage_key', ${storageKey}, true)`);

  const [doc] = await client
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.storageKey, storageKey),
        eq(documents.kind, encodeIndexed(WORKSPACE_KIND)),
        eq(documents.scopeKind, 'session'),
        eq(documents.ownerId, 0),
        eq(documents.family, 0),
        eq(documents.keyValue, encodeIndexed('')),
        isNull(documents.retiredAt),
      ),
    )
    .orderBy(desc(documents.createdAt))
    .limit(1);

  if (!doc) return 0;

  const [base] = await client
    .select({ seq: revisions.seq, version: revisions.version, content: revisions.content })
    .from(revisions)
    .where(
      and(
        eq(revisions.storageKey, storageKey),
        eq(revisions.documentId, doc.id),
        eq(revisions.kind, 'base'),
      ),
    )
    .orderBy(desc(revisions.seq))
    .limit(1);

  if (!base) return 0;

  const tail = await client
    .select({ kind: revisions.kind, version: revisions.version, content: revisions.content })
    .from(revisions)
    .where(
      and(
        eq(revisions.storageKey, storageKey),
        eq(revisions.documentId, doc.id),
        gt(revisions.seq, base.seq),
      ),
    )
    .orderBy(asc(revisions.seq));

  const value = tail.reduce((current, revision) => {
    if (revision.kind !== 'delta' || revision.version !== base.version) {
      throw new Error(`Workspace document ${doc.id} crosses a version boundary without a base`);
    }

    return apply(current, OpsText.parse(revision.content));
  }, BaseText.parse(base.content));

  const parsed = StoredWorkspace.safeParse(value);

  if (!parsed.success) return 0;

  const fileIds = [...new Set(Object.values(parsed.data.files).map((entry) => entry.fileId))];

  await inOrder(fileIds, (id) => discardFile(client, id));

  return fileIds.length;
};

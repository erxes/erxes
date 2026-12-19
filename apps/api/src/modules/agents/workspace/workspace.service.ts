import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { AssistantFileType } from '@erxes/core-contract';
import { enterScope, withOrg } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import { logger } from '~/logger';
import { type FileAccessScope, opensFiles, readOwnFile } from '~/modules/apiTools/fileAccess';
import { refusal } from '~/modules/apiTools/results';
import { plainText } from '~/modules/assistant/attachments';
import { DocumentTextError } from '~/modules/assistant/documentText';
import {
  discardFile,
  readFileBytes,
  readyFilesOfCaller,
  storeServerFile,
} from '~/modules/files/files.service';
import {
  entryAt,
  inferContentType,
  INVALID_WORKSPACE_PATH,
  isExpired,
  normalizeWorkspaceMime,
  normalizeWorkspacePath,
  WORKSPACE_FILES,
  WORKSPACE_LIMITS,
  WorkspaceDoc,
  type WorkspaceEntry,
  workspaceDownloadPath,
  workspaceFileName,
  workspaceQuotaError,
} from './workspaceDoc';

const log = logger.child({ component: 'workspace' });

const discardQuietly = (orgId: string, fileId: string, reason: string) =>
  withOrg(orgId, (tx) => discardFile(tx, fileId)).catch((error: unknown) => {
    log.warn({ err: error, fileId }, reason);
  });

const callerAccess = async (scope: FileAccessScope) => {
  const member = await scope.caller();

  if (!member) return refusal('UNAUTHORIZED', 'The member or key this acts as is no longer active');

  if (!opensFiles(member)) return refusal('DENIED', "This key's access doesn't open files");

  return { ok: true as const, member };
};

interface WorkspaceWriteOptions {
  contentType?: string | undefined;
  summary?: string | undefined;
}

export interface WorkspaceWriteResult {
  ok: true;
  path: string;
  fileId: string;
  name: string;
  contentType: string;
  size: number;
  downloadPath: string;
}

type Refusal = ReturnType<typeof refusal>;

export interface WorkspaceHandle {
  list(prefix?: string): Promise<
    | {
        ok: true;
        files: (WorkspaceEntry & { path: string; downloadPath: string })[];
      }
    | Refusal
  >;
  stat(
    path: string,
  ): Promise<(WorkspaceEntry & { ok: true; path: string; downloadPath: string }) | Refusal>;
  readText(path: string): Promise<
    | {
        ok: true;
        path: string;
        fileId: string;
        name: string;
        contentType: string;
        text: string;
        truncated: boolean;
      }
    | Refusal
  >;
  readBytes(
    path: string,
  ): Promise<{ ok: true; path: string; entry: WorkspaceEntry; body: Buffer } | Refusal>;
  writeBytes(
    path: string,
    body: Buffer,
    options?: WorkspaceWriteOptions,
  ): Promise<WorkspaceWriteResult | Refusal>;
  writeText(
    path: string,
    content: string,
    options?: WorkspaceWriteOptions,
  ): Promise<WorkspaceWriteResult | Refusal>;
  remove(path: string): Promise<{ ok: true; path: string; deleted: boolean } | Refusal>;
}

const entryOf = async (
  api: ToolExecutionApi,
  context: Context,
  path: string,
): Promise<{ ok: false; error: Refusal } | { ok: true; path: string; entry: WorkspaceEntry }> => {
  const normalized = normalizeWorkspacePath(path);

  if (!normalized) return { ok: false, error: refusal('INVALID_PATH', INVALID_WORKSPACE_PATH) };

  const doc = await api.snapshot(WorkspaceDoc, context);
  const entry = entryAt(doc?.files ?? {}, normalized);

  if (!entry) {
    return { ok: false, error: refusal('FILE_UNAVAILABLE', `No workspace file at ${normalized}`) };
  }

  return { ok: true, path: normalized, entry };
};

const writeToWorkspace = async (
  scope: FileAccessScope,
  api: ToolExecutionApi,
  context: Context,
  path: string,
  body: Buffer,
  options?: WorkspaceWriteOptions,
): Promise<WorkspaceWriteResult | Refusal> => {
  const normalized = normalizeWorkspacePath(path);

  if (!normalized) return refusal('INVALID_PATH', INVALID_WORKSPACE_PATH);

  const access = await callerAccess(scope);

  if (!access.ok) return access;

  const contentType = normalizeWorkspaceMime(options?.contentType ?? inferContentType(normalized));

  if (!contentType) return refusal('INVALID_INPUT', 'Invalid content type');

  if (body.length > WORKSPACE_LIMITS.maxFileBytes) {
    const maxMb = Math.round(WORKSPACE_LIMITS.maxFileBytes / (1024 * 1024));

    return refusal('FILE_TOO_LARGE', `Workspace files can be at most ${maxMb} MB`);
  }

  const before = await api.snapshot(WorkspaceDoc, context);
  const preLimit = workspaceQuotaError(before?.files ?? {}, normalized, body.length);

  if (preLimit) return refusal('WORKSPACE_LIMIT', preLimit);

  const stored = await enterScope(access.member, scope.orgId, () =>
    storeServerFile(scope.orgId, {
      name: workspaceFileName(normalized),
      contentType,
      body,
      source: WORKSPACE_FILES.source,
    }),
  );

  const committed = await api.commit(async (tx) => {
    const doc = await tx.doc(WorkspaceDoc);
    const limit = workspaceQuotaError(doc.files, normalized, stored.size);

    if (limit) return { limit, previousFileId: null };

    const previousFileId = entryAt(doc.files, normalized)?.fileId ?? null;

    for (const [at, entry] of Object.entries(doc.files)) {
      if (isExpired(entry)) delete doc.files[at];
    }

    doc.files[normalized] = {
      fileId: stored.id,
      contentType: stored.contentType,
      size: stored.size,
      updatedAt: new Date().toISOString(),
      summary: options?.summary?.trim() ? options.summary.trim().slice(0, 200) : null,
    };

    return { limit: null, previousFileId };
  }, context);

  if (committed.limit) {
    await discardQuietly(scope.orgId, stored.id, 'workspace: could not discard rejected file');

    return refusal('WORKSPACE_LIMIT', committed.limit);
  }

  if (committed.previousFileId && committed.previousFileId !== stored.id) {
    await discardQuietly(
      scope.orgId,
      committed.previousFileId,
      'workspace: could not discard replaced file',
    );
  }

  return {
    ok: true,
    path: normalized,
    fileId: stored.id,
    name: stored.name,
    contentType: stored.contentType,
    size: stored.size,
    downloadPath: workspaceDownloadPath(stored.id),
  };
};

const listWorkspace = async (
  scope: FileAccessScope,
  api: ToolExecutionApi,
  context: Context,
  prefix?: string,
) => {
  const access = await callerAccess(scope);

  if (!access.ok) return access;

  const doc = await api.snapshot(WorkspaceDoc, context);
  const cleaned = prefix ? prefix.replace(/^\/+/, '') : '';

  const files = Object.entries(doc?.files ?? {})
    .filter(([path, entry]) => !isExpired(entry) && path.startsWith(cleaned))
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([path, entry]) => ({
      path,
      ...entry,
      downloadPath: workspaceDownloadPath(entry.fileId),
    }));

  return { ok: true as const, files };
};

const statWorkspace = async (
  scope: FileAccessScope,
  api: ToolExecutionApi,
  context: Context,
  path: string,
) => {
  const access = await callerAccess(scope);

  if (!access.ok) return access;

  const found = await entryOf(api, context, path);

  if (!found.ok) return found.error;

  return {
    ok: true as const,
    path: found.path,
    ...found.entry,
    downloadPath: workspaceDownloadPath(found.entry.fileId),
  };
};

const readWorkspaceBytes = async (
  scope: FileAccessScope,
  api: ToolExecutionApi,
  context: Context,
  path: string,
) => {
  const access = await callerAccess(scope);

  if (!access.ok) return access;

  const found = await entryOf(api, context, path);

  if (!found.ok) return found.error;

  const [ready] = await enterScope(access.member, scope.orgId, () =>
    withOrg(scope.orgId, (tx) => readyFilesOfCaller(tx, [found.entry.fileId])),
  );

  if (!ready) return refusal('FILE_UNAVAILABLE', `No workspace file at ${found.path}`);

  try {
    const read = await readFileBytes(scope.orgId, found.entry.fileId);

    return { ok: true as const, path: found.path, entry: found.entry, body: read.body };
  } catch (error) {
    if (error instanceof ORPCError && error.code === 'NOT_FOUND') {
      return refusal('FILE_UNAVAILABLE', `Workspace file at ${found.path} was deleted`);
    }

    throw error;
  }
};

const TEXT_MAX = 2_000_000;

/** Text of a type the file reader doesn't know: a log, HTML, a path without an extension. */
const decoded = (path: string, body: Buffer) => {
  try {
    const { text, cut } = plainText(body, TEXT_MAX, false);

    return { name: workspaceFileName(path), text, truncated: cut !== null };
  } catch (error) {
    if (error instanceof DocumentTextError) return refusal('FILE_NOT_TEXT', error.message);

    throw error;
  }
};

const readWorkspaceText = async (
  scope: FileAccessScope,
  api: ToolExecutionApi,
  context: Context,
  path: string,
) => {
  const found = await entryOf(api, context, path);

  if (!found.ok) return found.error;

  const { fileId, contentType } = found.entry;

  const textOf = async () => {
    if (AssistantFileType.safeParse(contentType).success) return readOwnFile(scope, fileId);

    const stored = await readWorkspaceBytes(scope, api, context, path);

    return stored.ok ? decoded(found.path, stored.body) : stored;
  };

  const read = await textOf();

  return 'text' in read
    ? { ok: true as const, path: found.path, fileId, contentType, ...read }
    : read;
};

const removeFromWorkspace = async (
  scope: FileAccessScope,
  api: ToolExecutionApi,
  context: Context,
  path: string,
) => {
  const normalized = normalizeWorkspacePath(path);

  if (!normalized) return refusal('INVALID_PATH', INVALID_WORKSPACE_PATH);

  const access = await callerAccess(scope);

  if (!access.ok) return access;

  const previousFileId = await api.commit(async (tx) => {
    const doc = await tx.doc(WorkspaceDoc);
    const fileId = entryAt(doc.files, normalized)?.fileId ?? null;

    if (fileId) delete doc.files[normalized];

    return fileId;
  }, context);

  if (previousFileId) {
    await discardQuietly(scope.orgId, previousFileId, 'workspace: could not discard removed file');
  }

  return { ok: true as const, path: normalized, deleted: previousFileId !== null };
};

export const createWorkspace = (
  scope: FileAccessScope,
  api: ToolExecutionApi,
  context: Context,
): WorkspaceHandle => ({
  list: (prefix) => listWorkspace(scope, api, context, prefix),
  stat: (path) => statWorkspace(scope, api, context, path),
  readText: (path) => readWorkspaceText(scope, api, context, path),
  readBytes: (path) => readWorkspaceBytes(scope, api, context, path),
  writeBytes: (path, body, options) => writeToWorkspace(scope, api, context, path, body, options),
  writeText: (path, content, options) =>
    writeToWorkspace(scope, api, context, path, Buffer.from(content, 'utf8'), options),
  remove: (path) => removeFromWorkspace(scope, api, context, path),
});

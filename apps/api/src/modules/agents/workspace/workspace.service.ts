import type { Context } from '@earendil-works/chord/context';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { AssistantFileType } from '@erxes/core-contract';
import { enterScope, withOrg } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import {
  type FileAccessScope,
  opensFiles,
  readableFile,
  readOwnFile,
} from '~/modules/apiTools/fileAccess';
import { refusal } from '~/modules/apiTools/results';
import { plainText } from '~/modules/assistant/attachments';
import { DocumentTextError } from '~/modules/assistant/documentText';
import { readFileBytes, storeServerFile } from '~/modules/files/files.service';
import { indexWorkspaceFile, unindexWorkspaceFile } from './agentFileIndex';
import { discardQuietly, discardUnlessSaved } from './workspaceDiscard';
import {
  dropGone,
  entryAt,
  inferContentType,
  INVALID_WORKSPACE_PATH,
  type ListedEntry,
  listedEntry,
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
import { entryOf, readyIds, workspaceView } from './workspaceView';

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
  list(prefix?: string): Promise<{ ok: true; files: ListedEntry[] } | Refusal>;
  stat(path: string): Promise<(ListedEntry & { ok: true }) | Refusal>;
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

const TOO_LARGE = refusal(
  'FILE_TOO_LARGE',
  `Workspace files can be at most ${Math.round(WORKSPACE_LIMITS.maxFileBytes / (1024 * 1024))} MB`,
);

/** The manifest's files stored no more: people delete a chat's files in the agent's Files. */
const goneFiles = async (orgId: string, files: Readonly<Record<string, WorkspaceEntry>>) => {
  const ids = Object.values(files).map(({ fileId }) => fileId);
  const ready = await withOrg(orgId, (tx) => readyIds(tx, ids));

  return new Set(ids.filter((id) => !ready.has(id)));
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

  if (body.length > WORKSPACE_LIMITS.maxFileBytes) return TOO_LARGE;

  const before = await api.snapshot(WorkspaceDoc, context);
  const held = { ...before?.files };
  const gone = await goneFiles(scope.orgId, held);

  dropGone(held, gone);

  const preLimit = workspaceQuotaError(held, normalized, body.length);

  if (preLimit) return refusal('WORKSPACE_LIMIT', preLimit);

  const stored = await enterScope(access.member, scope.orgId, () =>
    storeServerFile(scope.orgId, {
      name: workspaceFileName(normalized),
      contentType,
      body,
      source: WORKSPACE_FILES.source,
    }),
  );

  const entry: WorkspaceEntry = {
    fileId: stored.id,
    contentType: stored.contentType,
    size: stored.size,
    updatedAt: new Date().toISOString(),
    summary: options?.summary?.trim() ? options.summary.trim().slice(0, 200) : null,
    writtenBy: api.conversationId,
  };

  const committed = await api
    .commit(async (tx) => {
      const doc = await tx.doc(WorkspaceDoc);

      dropGone(doc.files, gone);

      const limit = workspaceQuotaError(doc.files, normalized, stored.size);

      if (limit) return { limit, previousFileId: null };

      const previousFileId = entryAt(doc.files, normalized)?.fileId ?? null;

      doc.files[normalized] = entry;

      return { limit: null, previousFileId };
    }, context)
    .catch(async (error: unknown) => {
      await discardUnlessSaved(scope.orgId, api, context, stored.id);

      throw error;
    });

  if (committed.limit) {
    await discardQuietly(scope.orgId, stored.id, 'workspace: could not discard rejected file');

    return refusal('WORKSPACE_LIMIT', committed.limit);
  }

  if (scope.agentFiles) {
    await indexWorkspaceFile(scope.orgId, scope.agentFiles, normalized, entry);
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

  const cleaned = prefix ? prefix.replace(/^\/+/, '') : '';

  const files = [...(await workspaceView(scope, api, context))]
    .filter(([path]) => path.startsWith(cleaned))
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([path, entry]) => listedEntry(path, entry));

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

  const found = await entryOf(scope, api, context, path);

  if (!found.ok) return found.error;

  return { ok: true as const, ...listedEntry(found.path, found.entry) };
};

const readWorkspaceBytes = async (
  scope: FileAccessScope,
  api: ToolExecutionApi,
  context: Context,
  path: string,
) => {
  const access = await callerAccess(scope);

  if (!access.ok) return access;

  const found = await entryOf(scope, api, context, path);

  if (!found.ok) return found.error;

  if (!(await readableFile(scope, access.member, found.entry.fileId))) {
    return refusal('FILE_UNAVAILABLE', `No workspace file at ${found.path}`);
  }

  // The chat's own files never pass this; people can upload larger ones to the agent.
  if (found.entry.size > WORKSPACE_LIMITS.maxFileBytes) return TOO_LARGE;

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
  const found = await entryOf(scope, api, context, path);

  if (!found.ok) return found.error;

  const { fileId, contentType } = found.entry;

  const textOf = async () => {
    if (AssistantFileType.safeParse(contentType).success) return readOwnFile(scope, fileId);

    const stored = await readWorkspaceBytes(scope, api, context, path);

    if (!stored.ok) return stored;

    const text = decoded(found.path, stored.body);

    // The path may have been rewritten since `found`: name the file these bytes are from.
    return 'text' in text
      ? { ...text, fileId: stored.entry.fileId, contentType: stored.entry.contentType }
      : text;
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

    if (scope.agentFiles) {
      await unindexWorkspaceFile(scope.orgId, scope.agentFiles, normalized, previousFileId);
    }
  } else if ((await entryOf(scope, api, context, normalized)).ok) {
    return refusal(
      'FILE_PROTECTED',
      `A team member uploaded ${normalized} for every chat; only people can delete it, in Files`,
    );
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

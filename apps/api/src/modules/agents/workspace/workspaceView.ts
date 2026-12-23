import type { Context } from '@earendil-works/chord/context';
import { ROOT_CONVERSATION_ID, type ToolExecutionApi } from '@earendil-works/pi-durable';
import { type Db, files, withOrg } from '@erxes/core-db';
import { and, eq, inArray } from 'drizzle-orm';
import type { FileAccessScope } from '~/modules/apiTools/fileAccess';
import { refusal } from '~/modules/apiTools/results';
import { type AgentFilesOwner, uploadedFilesOf } from './agentFileIndex';
import {
  INVALID_WORKSPACE_PATH,
  isExpired,
  normalizeWorkspacePath,
  WorkspaceDoc,
  type WorkspaceEntry,
} from './workspaceDoc';

type Refusal = ReturnType<typeof refusal>;

const uploadedEntries = async (
  client: Db,
  owner: AgentFilesOwner,
): Promise<[string, WorkspaceEntry][]> =>
  (await uploadedFilesOf(client, owner)).map(({ path, summary, updatedAt, file }) => [
    path,
    {
      fileId: file.id,
      contentType: file.contentType,
      size: file.size,
      updatedAt: updatedAt.toISOString(),
      summary,
      writtenBy: ROOT_CONVERSATION_ID,
    },
  ]);

/** The ones still stored: a member may have deleted a chat's file in the agent's Files. */
export const readyIds = async (client: Db, ids: string[]) => {
  if (!ids.length) return new Set<string>();

  const rows = await client
    .select({ id: files.id })
    .from(files)
    .where(and(inArray(files.id, ids), eq(files.status, 'ready')));

  return new Set(rows.map(({ id }) => id));
};

/**
 * What the chat's tools see at each path: its own workspace's files and, under them, those people
 * uploaded to the agent. The chat's own file wins at a path both have.
 */
export const workspaceView = async (
  { orgId, agentFiles }: Pick<FileAccessScope, 'orgId' | 'agentFiles'>,
  api: ToolExecutionApi,
  context: Context,
): Promise<ReadonlyMap<string, WorkspaceEntry>> => {
  const doc = await api.snapshot(WorkspaceDoc, context);
  const own = Object.entries(doc?.files ?? {}).filter(([, entry]) => !isExpired(entry));

  if (!agentFiles) return new Map(own);

  return withOrg(orgId, async (tx) => {
    const ready = await readyIds(
      tx,
      own.map(([, { fileId }]) => fileId),
    );

    return new Map([
      ...(await uploadedEntries(tx, agentFiles)),
      ...own.filter(([, { fileId }]) => ready.has(fileId)),
    ]);
  });
};

export const entryOf = async (
  scope: Pick<FileAccessScope, 'orgId' | 'agentFiles'>,
  api: ToolExecutionApi,
  context: Context,
  path: string,
): Promise<{ ok: false; error: Refusal } | { ok: true; path: string; entry: WorkspaceEntry }> => {
  const normalized = normalizeWorkspacePath(path);

  if (!normalized) return { ok: false, error: refusal('INVALID_PATH', INVALID_WORKSPACE_PATH) };

  const entry = (await workspaceView(scope, api, context)).get(normalized);

  if (!entry) {
    return { ok: false, error: refusal('FILE_UNAVAILABLE', `No workspace file at ${normalized}`) };
  }

  return { ok: true, path: normalized, entry };
};

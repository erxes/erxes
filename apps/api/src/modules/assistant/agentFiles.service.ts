import { AGENT_FILES_MAX, type SaveAgentFile } from '@erxes/core-contract/agentFiles';
import { AssistantDocumentType, AssistantImageType } from '@erxes/core-contract';
import {
  actorOf,
  agentFiles,
  assistantThreads,
  caller,
  type Db,
  files,
  newId,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { and, desc, eq, getTableColumns, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { callerCan } from '~/http/access';
import { fail, notFound } from '~/http/errors';
import { type AgentFilesOwner, filesOwnedBy } from '~/modules/agents/workspace/agentFileIndex';
import {
  INVALID_WORKSPACE_PATH,
  normalizeWorkspacePath,
  WORKSPACE_FILES,
} from '~/modules/agents/workspace/workspaceDoc';
import {
  discardFile,
  discardFiles,
  readFileBytes,
  readyFilesOfCaller,
} from '~/modules/files/files.service';
import { oneRow } from '~/lib/rows';
import { teamAgentOf } from './teamAgent';
import { sharedThread } from './threads.service';

const PREVIEW_BYTES = 256 * 1024;

/** A preview reads the whole file from storage: a larger one is downloaded instead. */
const PREVIEW_FILE_MAX = 20 * 1024 * 1024;

const shown = {
  ...getTableColumns(agentFiles),
  downloadPath: sql<string>`'/core/v1/files/' || ${agentFiles.fileId} || '/download?download=1'`.as(
    'download_path',
  ),
};

/** The AI employee's files, which is on the team; without one, the caller's assistant's. */
const ownerOf = async (client: Db, actsAs: string | null | undefined): Promise<AgentFilesOwner> => {
  if (!actsAs) return { agentId: null, userId: caller('user').userId };

  if (!(await teamAgentOf(client, actsAs))) throw notFound('Agent');

  return { agentId: actsAs, userId: null };
};

/**
 * Stored still, and either uploaded for every chat or written in one the caller reads: the team
 * shares an AI employee's chats, and the files made in one. The assistant's stay its member's, as do
 * those of an AI employee's work and replies.
 */
const openToCaller = () =>
  and(
    eq(files.status, 'ready'),
    or(
      isNull(agentFiles.threadId),
      and(
        or(eq(assistantThreads.userId, caller('user').userId), sharedThread()),
        sql`${agentFiles.updatedAt} > now() - make_interval(days => ${WORKSPACE_FILES.days})`,
      ),
    ),
  );

export const listAgentFiles = async (client: Db, { actsAs }: { actsAs?: string | undefined }) => {
  const latest = client
    .selectDistinctOn([agentFiles.path], shown)
    .from(agentFiles)
    .innerJoin(files, eq(files.id, agentFiles.fileId))
    .leftJoin(assistantThreads, eq(assistantThreads.id, agentFiles.threadId))
    .where(and(filesOwnedBy(await ownerOf(client, actsAs)), openToCaller()))
    .orderBy(agentFiles.path, desc(agentFiles.updatedAt), desc(agentFiles.id))
    .as('latest');

  return {
    data: await client
      .select()
      .from(latest)
      .orderBy(desc(latest.updatedAt), desc(latest.id))
      .limit(AGENT_FILES_MAX),
  };
};

const findAgentFile = async (client: Db, id: string) => {
  const [found] = await client
    .select(getTableColumns(agentFiles))
    .from(agentFiles)
    .innerJoin(files, eq(files.id, agentFiles.fileId))
    .leftJoin(assistantThreads, eq(assistantThreads.id, agentFiles.threadId))
    .where(
      and(
        eq(agentFiles.id, id),
        or(isNotNull(agentFiles.agentId), eq(agentFiles.userId, caller('user').userId)),
        openToCaller(),
      ),
    )
    .limit(1);

  if (!found) throw notFound('File');

  await ownerOf(client, found.agentId);

  return found;
};

/** The text at the start of a file; null for one that is not UTF-8 text. */
const previewOf = (body: Buffer) => {
  const truncated = body.length > PREVIEW_BYTES;

  try {
    // `stream` leaves out the half of a character the cut may end in.
    const text = new TextDecoder('utf-8', { fatal: true }).decode(body.subarray(0, PREVIEW_BYTES), {
      stream: truncated,
    });

    return text.includes('\0') ? null : { text, truncated };
  } catch (error) {
    if (error instanceof TypeError) return null;

    throw error;
  }
};

const isBinary = (contentType: string) =>
  AssistantImageType.safeParse(contentType).success ||
  AssistantDocumentType.safeParse(contentType).success;

/** Reads the bytes after its own short scope: call it outside any scope. */
export const readAgentFile = async (id: string) => {
  const orgId = requestOrgId();
  const { fileId, contentType, size } = await withOrg(orgId, (tx) => findAgentFile(tx, id));

  if (isBinary(contentType) || size > PREVIEW_FILE_MAX) {
    return { previewable: false as const, contentType };
  }

  const preview = previewOf((await readFileBytes(orgId, fileId)).body);

  return preview
    ? { previewable: true as const, contentType, ...preview }
    : { previewable: false as const, contentType };
};

/** Discards a stored file once no agent's list names it. */
const discardUnlisted = async (client: Db, fileId: string) => {
  const [listed] = await client
    .select({ id: agentFiles.id })
    .from(agentFiles)
    .where(eq(agentFiles.fileId, fileId))
    .limit(1);

  if (!listed) await discardFile(client, fileId);
};

const assertMayChange = async (client: Db, fileId: string) => {
  if (callerCan('assistant.manage')) return;

  const { actorType, actorId } = actorOf(caller());

  const [added] = await client
    .select({ id: files.id })
    .from(files)
    .where(
      and(eq(files.id, fileId), eq(files.actorType, actorType), eq(files.actorId, actorId ?? '')),
    )
    .limit(1);

  if (!added)
    throw fail(
      'NOT_ALLOWED',
      'Only who added this file or someone who manages AI employees can change it',
    );
};

export const removeAgentFiles = async (client: Db, agentUserId: string) => {
  const removed = await client
    .delete(agentFiles)
    .where(eq(agentFiles.agentId, agentUserId))
    .returning({ fileId: agentFiles.fileId });

  const fileIds = [...new Set(removed.map((row) => row.fileId))];

  if (!fileIds.length) return;

  const listed = await client
    .selectDistinct({ fileId: agentFiles.fileId })
    .from(agentFiles)
    .where(inArray(agentFiles.fileId, fileIds));

  const kept = new Set(listed.map((row) => row.fileId));

  await discardFiles(
    client,
    fileIds.filter((fileId) => !kept.has(fileId)),
  );
};

export const saveAgentFile = async (
  client: Db,
  { actsAs, path: asked, fileId, summary }: SaveAgentFile,
) => {
  const path = normalizeWorkspacePath(asked);

  if (!path) {
    throw fail('INVALID_INPUT', INVALID_WORKSPACE_PATH, {
      issues: [{ path: ['path'], message: INVALID_WORKSPACE_PATH }],
    });
  }

  const owner = await ownerOf(client, actsAs);
  const [file] = await readyFilesOfCaller(client, [fileId]);

  if (!file) throw notFound('File');

  const [replaced] = await client
    .select({ fileId: agentFiles.fileId })
    .from(agentFiles)
    .where(and(filesOwnedBy(owner), isNull(agentFiles.threadId), eq(agentFiles.path, path)))
    .for('update');

  if (replaced && owner.agentId !== null) await assertMayChange(client, replaced.fileId);

  const values = {
    fileId,
    contentType: file.contentType,
    size: file.size,
    summary: summary || null,
  };

  const byAgent = owner.agentId !== null;

  const saved = oneRow(
    await client
      .insert(agentFiles)
      .values({ id: newId(), ...owner, path, ...values })
      .onConflictDoUpdate({
        target: [
          agentFiles.orgId,
          byAgent ? agentFiles.agentId : agentFiles.userId,
          agentFiles.path,
        ],
        targetWhere: and(
          isNull(agentFiles.threadId),
          isNotNull(byAgent ? agentFiles.agentId : agentFiles.userId),
        ),
        set: { ...values, updatedAt: sql`now()` },
      })
      .returning(shown),
  );

  if (replaced && replaced.fileId !== fileId) await discardUnlisted(client, replaced.fileId);

  return saved;
};

export const deleteAgentFile = async (client: Db, id: string) => {
  const found = await findAgentFile(client, id);

  if (found.agentId !== null) await assertMayChange(client, found.fileId);

  await client.delete(agentFiles).where(eq(agentFiles.id, id));
  await discardUnlisted(client, found.fileId);

  return found;
};

import { type ConversationId, ROOT_CONVERSATION_ID } from '@earendil-works/pi-durable';
import { agentFiles, assistantSubagents, type Db, files, newId, withOrg } from '@erxes/core-db';
import { and, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { logger } from '~/logger';
import type { WorkspaceEntry } from './workspaceDoc';

const log = logger.child({ component: 'workspace' });

/** Whose files a chat reads: an AI employee's (`agentId`) or a member's assistant's (`userId`). */
export interface AgentFilesOwner {
  agentId: string | null;
  userId: string | null;
}

/** The chat whose workspace files are listed with its agent's. */
export interface AgentFilesOfThread extends AgentFilesOwner {
  threadId: string;
}

export const filesOwnedBy = ({ agentId, userId }: AgentFilesOwner) =>
  agentId === null
    ? and(isNull(agentFiles.agentId), eq(agentFiles.userId, userId ?? ''))
    : eq(agentFiles.agentId, agentId);

/** The ready files people gave the agent for every chat, or those of them with one of `ids`. */
export const uploadedFilesOf = (client: Db, owner: AgentFilesOwner, ids?: string[]) =>
  client
    .select({
      path: agentFiles.path,
      summary: agentFiles.summary,
      updatedAt: agentFiles.updatedAt,
      file: files,
    })
    .from(agentFiles)
    .innerJoin(files, eq(files.id, agentFiles.fileId))
    .where(
      and(
        filesOwnedBy(owner),
        isNull(agentFiles.threadId),
        eq(files.status, 'ready'),
        ids ? inArray(agentFiles.fileId, ids) : undefined,
      ),
    );

const subagentTitle = async (client: Db, threadId: string, conversationId: ConversationId) => {
  if (conversationId === ROOT_CONVERSATION_ID) return null;

  const [found] = await client
    .select({ title: assistantSubagents.title })
    .from(assistantSubagents)
    .where(
      and(
        eq(assistantSubagents.threadId, threadId),
        eq(assistantSubagents.conversationId, conversationId),
      ),
    )
    .limit(1);

  return found?.title ?? null;
};

/** The workspace manifest is the truth: an index that fell behind is logged, and the file stays. */
const logged = (change: Promise<unknown>, owner: AgentFilesOfThread, path: string) =>
  change.then(
    () => undefined,
    (error: unknown) => {
      log.warn(
        { err: error, threadId: owner.threadId, path },
        'workspace: could not index a file of an agent',
      );
    },
  );

/** Lists a file the chat's workspace now holds among its agent's files. */
export const indexWorkspaceFile = (
  orgId: string,
  owner: AgentFilesOfThread,
  path: string,
  entry: WorkspaceEntry,
) =>
  logged(
    withOrg(orgId, async (tx) => {
      const shown = {
        fileId: entry.fileId,
        contentType: entry.contentType,
        size: entry.size,
        summary: entry.summary,
        writtenBySubagent: await subagentTitle(tx, owner.threadId, entry.writtenBy),
        updatedAt: new Date(entry.updatedAt),
      };

      await tx
        .insert(agentFiles)
        .values({
          id: newId(),
          agentId: owner.agentId,
          userId: owner.userId,
          threadId: owner.threadId,
          path,
          ...shown,
        })
        .onConflictDoUpdate({
          target: [agentFiles.orgId, agentFiles.threadId, agentFiles.path],
          targetWhere: isNotNull(agentFiles.threadId),
          set: shown,
          // Two sub-agents may write one path at once: the later write stays listed.
          setWhere: lte(agentFiles.updatedAt, shown.updatedAt),
        });
    }),
    owner,
    path,
  );

/** Takes a file the chat's workspace dropped off the list. */
export const unindexWorkspaceFile = (
  orgId: string,
  owner: AgentFilesOfThread,
  path: string,
  fileId: string,
) =>
  logged(
    withOrg(orgId, (tx) =>
      tx
        .delete(agentFiles)
        .where(
          and(
            eq(agentFiles.threadId, owner.threadId),
            eq(agentFiles.path, path),
            eq(agentFiles.fileId, fileId),
          ),
        ),
    ),
    owner,
    path,
  );

import {
  caller,
  type ChatArtifact,
  chatChannels,
  chatMessages,
  enterScope,
  withOrg,
} from '@erxes/core-db';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { callerOfRow, memberRow } from '~/http/members';
import { openDirect } from './channels.service';
import { insertMessage } from './messageWrites';

/** Read the writer's team role each time we check the channel's posting rules. */
export const chatWriter = async (orgId: string, agentId: string) => {
  const row = await memberRow(orgId, agentId);

  if (row?.kind !== 'agent' || row.status !== 'active') return null;

  return { ...callerOfRow(row), assistant: 'org' as const };
};

const PRIOR_BODY_MAX = 600;

/** Latest non-deleted message the AI employee sent in its direct chat with the current member. */
export const lastDirectFromAgent = async (orgId: string, agentId: string) => {
  const { userId } = caller('user');
  const directKey = [userId, agentId].toSorted().join(',');

  return withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ body: chatMessages.body, createdAt: chatMessages.createdAt })
      .from(chatMessages)
      .innerJoin(chatChannels, eq(chatChannels.id, chatMessages.channelId))
      .where(
        and(
          eq(chatChannels.directKey, directKey),
          eq(chatMessages.userId, agentId),
          eq(chatMessages.kind, 'message'),
          isNull(chatMessages.threadId),
          isNull(chatMessages.deletedAt),
        ),
      )
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(1);

    if (!row) return null;

    const body =
      row.body.length > PRIOR_BODY_MAX ? `${row.body.slice(0, PRIOR_BODY_MAX)}…` : row.body;

    return { body, createdAt: row.createdAt };
  });
};

/**
 * Posts an AI employee's message into its direct chat with the current member, opening the
 * conversation on first use. Does not emit `core.chat.direct` so callers send their own notice.
 */
export const postDirectFromAgent = async (
  orgId: string,
  agentId: string,
  body: string,
  automation?: { id: string; name: string },
  artifacts?: ChatArtifact[],
) => {
  const employee = await chatWriter(orgId, agentId);

  if (!employee) return null;

  const channel = await withOrg(orgId, (tx) => openDirect(tx, { userIds: [agentId] }));

  const message = await enterScope(employee, orgId, () =>
    withOrg(orgId, (tx) =>
      insertMessage(tx, { channelId: channel.id, body: body || '…', automation, artifacts }),
    ),
  );

  return message ? { channelId: channel.id, messageId: message.id } : null;
};

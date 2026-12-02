import { BOT_NOTIFICATION_EVENT, BotNotification } from '@erxes/core-contract';
import type { DeliveredEvent } from '@erxes/plugin-sdk';
import { PLUGIN } from '#/config.ts';
import { core } from '#/core.ts';

const BOT_NAME = '__title__ bot';

const replyTo = (title: string) => `Thanks for "${title}". I am an example bot: I only say this.`;

export const joinTeam = async (orgId: string) => {
  const users = core.forOrg(orgId).users;
  const { data } = await users.list({ kind: 'bot', limit: 100 });

  if (!data.some((user) => user.plugin === PLUGIN))
    await users.add({ fullName: BOT_NAME, bot: true });
};

export const onBotEvent = async (event: DeliveredEvent) => {
  if (event.type !== BOT_NOTIFICATION_EVENT) return;

  const notice = BotNotification.parse(event.data.payload);
  const { kind, title, entityType, entityId, noteId, agentKeyId } = notice;

  if (kind !== 'core.note.mentioned' || agentKeyId || !noteId || !entityType || !entityId) return;

  await core.forOrg(event.organizationId).activities.create({
    targetType: entityType,
    targetId: entityId,
    type: `${PLUGIN}.bot.replied`,
    summary: replyTo(title),
    actorUserId: notice.userId,
    dedupeKey: `bot-reply:${noteId}`,
  });
};

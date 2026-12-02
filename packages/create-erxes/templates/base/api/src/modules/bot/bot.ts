import { BOT_NOTIFICATION_EVENT, BotNotification } from '@erxes/core-contract';
import type { DeliveredEvent } from '@erxes/plugin-sdk';
import { z } from 'zod';
import { PLUGIN } from '#/config.ts';
import { core } from '#/core.ts';

const BOT_NAME = '__title__ bot';

export const BOT_REPLY = 'Thanks for the mention. I am an example bot: I only say this.';

export const joinTeam = async (orgId: string) => {
  const users = core.forOrg(orgId).users;
  const { data } = await users.list({ kind: 'bot', limit: 100 });
  const own = data.find((user) => user.plugin === PLUGIN);

  if (!own) await users.add({ fullName: BOT_NAME, bot: true });
  else if (own.status === 'disabled') await users.enable({ id: own.id });
};

const Mention = z.object({ noteId: z.string() });

export const onBotEvent = async (event: DeliveredEvent) => {
  if (event.type !== BOT_NOTIFICATION_EVENT) return;

  const notice = BotNotification.parse(event.data.payload);
  const mention = Mention.safeParse(notice.data);

  if (notice.kind !== 'core.note.mentioned' || !mention.success) return;

  if (!notice.entityType || !notice.entityId) return;

  await core.forOrg(event.organizationId).activities.create({
    targetType: notice.entityType,
    targetId: notice.entityId,
    type: `${PLUGIN}.bot.replied`,
    summary: BOT_REPLY,
    actorUserId: notice.userId,
    dedupeKey: `bot-reply:${mention.data.noteId}`,
  });
};

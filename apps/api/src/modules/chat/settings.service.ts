import { chatMessages, type Db, organizations } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { oneRow } from '~/lib/rows';
import { deleteInBatches } from '~/lib/sequence';
import { recordAudit } from '~/modules/audit/audit.service';
import type { ChatInputs } from './inputs';

type Inputs = ChatInputs<'chat'>;

/** The organisation's chat settings, with the defaults for what is unset. */
export const chatSettings = async (client: Db) => {
  const [org] = await client.select({ settings: organizations.settings }).from(organizations);
  const chat = org?.settings.chat ?? {};

  return { agentIds: chat.agentIds ?? null, retentionDays: chat.retentionDays ?? null };
};

/** The AI employees of `ids` that answer in chat. */
export const answeringAgents = async (client: Db, ids: string[]) => {
  const { agentIds } = await chatSettings(client);

  return agentIds ? ids.filter((id) => agentIds.includes(id)) : ids;
};

const SETTING_KEYS = ['agentIds', 'retentionDays'] as const;

export const updateChatSettings = async (client: Db, changes: Inputs['updateSettings']) => {
  const before = await chatSettings(client);
  const next = { ...before, ...changes };

  // Unset is the default: every AI employee answers, messages are kept.
  const chat = {
    ...(next.agentIds ? { agentIds: next.agentIds } : {}),
    ...(next.retentionDays ? { retentionDays: next.retentionDays } : {}),
  };

  const organization = oneRow(
    await client
      .update(organizations)
      .set({
        settings: sql`jsonb_set(${organizations.settings}, '{chat}', ${JSON.stringify(chat)}::jsonb)`,
        updatedAt: sql`now()`,
      })
      .returning({ id: organizations.id }),
  );

  const after = await chatSettings(client);

  const changed = SETTING_KEYS.filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  );

  await recordAudit(client, {
    action: 'settings.chat_changed',
    targetType: 'organization',
    targetId: organization.id,
    changes: Object.fromEntries(changed.map((key) => [key, [before[key], after[key]]])),
  });

  return after;
};

/**
 * Deletes the messages older than each organisation's `chat.retentionDays`, across
 * organisations: a thread goes once its last reply is that old too.
 */
export const pruneChatMessages = (client: Db) =>
  deleteInBatches(200, 5000, () =>
    client.execute(sql`
      delete from ${chatMessages} where id in (
        select m.id from ${chatMessages} m join ${organizations} o on o.id = m.org_id
        where o.settings -> 'chat' ? 'retentionDays'
          and coalesce(m.last_reply_at, m.created_at)
            < now() - make_interval(days => (o.settings -> 'chat' ->> 'retentionDays')::int)
        limit 5000
      )
    `),
  );

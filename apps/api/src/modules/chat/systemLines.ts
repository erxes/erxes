import type { CHAT_SYSTEM_LINES } from '@erxes/core-db/enums';
import { caller, chatMessages, type Db, newId } from '@erxes/core-db';

/** Core's own line in a conversation: who joined, who renamed it, which app it was bridged to. */
export const systemLine = (
  client: Db,
  channelId: string,
  line: (typeof CHAT_SYSTEM_LINES)[number],
  detail: { body?: string; mentions?: string[] } = {},
) =>
  client.insert(chatMessages).values({
    id: newId(),
    channelId,
    userId: caller('user').userId,
    kind: 'system',
    body: detail.body ? `${line} ${detail.body}` : line,
    mentions: detail.mentions ?? [],
  });

/** An AI employee answers a message it was mentioned in, or sent in its direct conversation. */
export const CHAT_AGENT_QUEUE = 'chat.agent';

/** A message goes out over one bridge to another app. */
export const CHAT_BRIDGE_QUEUE = 'chat.bridge';

/** A message another app sent comes in over one bridge. */
export const CHAT_INBOUND_QUEUE = 'chat.inbound';

/** Where a conversation opens in the app, at a thread when it's about a reply. */
export const chatLink = (channelId: string, threadId?: string | null) =>
  threadId ? `/chat/${channelId}?thread=${threadId}` : `/chat/${channelId}`;

/** An AI employee answers a message it was mentioned in, or sent in its direct conversation. */
export const CHAT_AGENT_QUEUE = 'chat.agent';

/** A message goes out over one bridge to another app. */
export const CHAT_BRIDGE_QUEUE = 'chat.bridge';

/** Where a conversation opens in the app, at a thread when it's about a reply. */
export const chatLink = (channelId: string, threadId?: string | null) =>
  threadId ? `/chat/${channelId}?thread=${threadId}` : `/chat/${channelId}`;

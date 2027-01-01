import { isMuted, isUnread } from './UnreadBadge';
import { useChannels } from './useChat';

/** Mentions of the member, and whether anything is unread, across their conversations. */
export const useUnread = () => {
  const channels = useChannels().data?.data ?? [];

  return {
    mentions: channels.reduce((sum, channel) => sum + channel.mentionCount, 0),
    // Muted conversations stay quiet here; a mention in one still counts.
    unread: channels.some((channel) => isUnread(channel) && !isMuted(channel)),
  };
};

import type { ChatChannel } from '@erxes/core-contract';
import { Sidebar } from 'erxes-ui';

type Unread = Pick<ChatChannel, 'unreadCount' | 'mentionCount'>;

export const isUnread = ({ unreadCount, mentionCount }: Unread) =>
  unreadCount > 0 || mentionCount > 0;

/** On a conversation's row: how often it mentions the member, or a dot for other new messages. */
export const UnreadBadge = ({ channel, className }: { channel: Unread; className?: string }) => {
  if (!isUnread(channel)) return null;

  return (
    <Sidebar.MenuBadge className={className}>
      {channel.mentionCount > 0 ? (
        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-2xs font-semibold text-destructive-foreground">
          {channel.mentionCount}
        </span>
      ) : (
        <span className="size-2 rounded-full bg-primary" />
      )}
    </Sidebar.MenuBadge>
  );
};

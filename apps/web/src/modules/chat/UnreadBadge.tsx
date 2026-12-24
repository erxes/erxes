import type { ChatChannel } from '@erxes/core-contract';
import { cn, Sidebar } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useSomeoneTyping } from './typing';
import { TypingDots } from './TypingDots';

type Unread = Pick<ChatChannel, 'unreadCount' | 'mentionCount' | 'membership'>;

type Row = Unread & Pick<ChatChannel, 'id' | 'lastMessageAt'>;

/** New messages in it, or the member marked it unread. */
export const isUnread = ({ unreadCount, mentionCount, membership }: Unread) =>
  unreadCount > 0 || mentionCount > 0 || Boolean(membership?.markedUnread);

/** Whether the member hears nothing from the conversation now. */
export const isMuted = ({ membership }: Pick<ChatChannel, 'membership'>) =>
  membership?.notify === 'none' ||
  Boolean(membership?.mutedUntil && Date.parse(membership.mutedUntil) > Date.now());

/** A conversation's name on its row, bold while unread, with room for the badge over its end. */
export const RowName = ({
  channel,
  className,
  children,
}: {
  channel: Row;
  className?: string | undefined;
  children: ReactNode;
}) => {
  const typing = useSomeoneTyping(channel);
  const unread = isUnread(channel);

  return (
    <span
      className={cn(
        'min-w-0 flex-1 truncate',
        className,
        unread && 'pr-5 font-semibold text-foreground',
        typing && 'pr-8',
      )}
    >
      {children}
    </span>
  );
};

/**
 * On a conversation's row: how often it mentions the member, else that someone is typing in it,
 * or a dot for other new messages.
 */
export const UnreadBadge = ({ channel, className }: { channel: Row; className?: string }) => {
  const typing = useSomeoneTyping(channel);

  if (!typing && !isUnread(channel)) return null;

  return (
    <Sidebar.MenuBadge className={className}>
      {channel.mentionCount > 0 ? (
        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-2xs font-semibold text-destructive-foreground">
          {channel.mentionCount}
        </span>
      ) : (
        <>{typing ? <TypingDots /> : <span className="size-2 rounded-full bg-primary" />}</>
      )}
    </Sidebar.MenuBadge>
  );
};

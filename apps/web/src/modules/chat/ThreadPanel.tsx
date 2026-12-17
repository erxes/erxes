import type { ChatChannel } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { IconX } from '@tabler/icons-react';
import { Button, IconTip, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Composer } from './Composer';
import { MessageItem } from './MessageItem';
import { useMemberMap } from './Reactions';
import { channelTitle, useThread } from './useChat';

/** A side panel header: a title, what it belongs to, and a close button. */
export const PanelTitle = ({
  title,
  subtitle,
  onClose,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
}) => {
  const { t } = useTranslation('chat');

  return (
    // On phones the panel covers the page, so it leaves room for the sidebar's expand button too.
    <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4 max-md:navigation-collapsed:pl-13">
      <div className="flex min-w-0 flex-1 items-baseline gap-2">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {subtitle && <span className="truncate text-xs text-muted-foreground">{subtitle}</span>}
      </div>
      <IconTip label={t('close', 'Close')}>
        <Button variant="ghost" size="icon" aria-label={t('close', 'Close')} onClick={onClose}>
          <IconX />
        </Button>
      </IconTip>
    </div>
  );
};

/** A message's thread beside the conversation: the message, its replies and a reply box. */
export const ThreadPanel = ({
  channel,
  threadId,
  onClose,
}: {
  channel: ChatChannel;
  threadId: string;
  onClose: () => void;
}) => {
  const { t } = useTranslation('chat');
  const members = useMemberMap();
  const thread = useThread(threadId, channel.id);
  const subtitle = channel.kind === 'channel' ? `#${channel.name ?? ''}` : channelTitle(channel);

  return (
    <aside
      aria-label={t('thread', 'Thread')}
      className="flex min-h-0 w-full flex-col border-l bg-background md:w-96 md:shrink-0"
    >
      <PanelTitle title={t('thread', 'Thread')} subtitle={subtitle} onClose={onClose} />
      {thread.isPending && (
        <div className="flex flex-1 justify-center p-8">
          <Spinner />
        </div>
      )}
      {thread.isError && (
        <p role="alert" className="p-4 text-sm text-destructive-text">
          {messageOf(thread.error)}
        </p>
      )}
      {thread.data && (
        <>
          <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
            <div className="flex flex-col pb-3">
              <MessageItem
                message={thread.data.root}
                grouped={false}
                members={members}
                canManage={channel.canManage}
                inThread
                onOpenThread={() => undefined}
              />
              <div className="flex items-center gap-2 px-5 py-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {t('replies', '{{count}} replies', { count: thread.data.replies.length })}
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>
              {thread.data.replies.map((reply) => (
                <MessageItem
                  key={reply.id}
                  message={reply}
                  grouped={false}
                  members={members}
                  canManage={channel.canManage}
                  inThread
                  onOpenThread={() => undefined}
                />
              ))}
            </div>
          </div>
          {channel.membership && !channel.archivedAt && (
            <Composer
              channelId={channel.id}
              threadId={thread.data.root.id}
              placeholder={t('reply-placeholder', 'Reply…')}
              focusOnOpen
            />
          )}
        </>
      )}
    </aside>
  );
};

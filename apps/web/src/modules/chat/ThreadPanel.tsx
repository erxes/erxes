import type { ChatChannel } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Composer } from './Composer';
import { MessageItem } from './MessageItem';
import { PanelTitle } from './PanelTitle';
import { useMemberMap } from './Reactions';
import { TypingRow } from './TypingRow';
import { channelTitle, useThread } from './useChat';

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
      className="flex min-h-0 w-full flex-col bg-background @5xl/record-panel:w-96 @5xl/record-panel:shrink-0 @5xl/record-panel:border-l"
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
              <TypingRow
                channelId={channel.id}
                threadId={thread.data.root.id}
                messages={thread.data.replies}
                members={members}
              />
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

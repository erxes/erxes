import type { ChatChannel, ChatMessage, User } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ChannelModel } from './ChannelModel';
import { ChatDropZone } from './ChatDropZone';
import { Composer } from './Composer';
import { MessageItem } from './MessageItem';
import { PanelTitle } from './PanelTitle';
import { useMemberMap } from './Reactions';
import { TypingRow } from './TypingRow';
import { channelTitle, useThread } from './useChat';

const ThreadMessages = ({
  channel,
  root,
  replies,
  members,
}: {
  channel: ChatChannel;
  root: ChatMessage;
  replies: ChatMessage[];
  members: Map<string, User>;
}) => {
  const { t } = useTranslation('chat');
  const canReply = Boolean(channel.membership && !channel.archivedAt);

  return (
    <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
      <div className="flex flex-col pb-3">
        <MessageItem
          message={root}
          grouped={false}
          members={members}
          canManage={channel.canManage}
          channelKind={channel.kind}
          live={canReply && replies.length === 0}
          inThread
          onOpenThread={() => undefined}
        />
        <div className="flex items-center gap-2 px-5 py-2">
          <span className="text-xs font-medium text-muted-foreground">
            {t('replies', '{{count}} replies', { count: replies.length })}
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>
        {replies.map((reply, index) => (
          <MessageItem
            key={reply.id}
            message={reply}
            grouped={false}
            members={members}
            canManage={channel.canManage}
            channelKind={channel.kind}
            live={canReply && index === replies.length - 1}
            inThread
            onOpenThread={() => undefined}
          />
        ))}
        <TypingRow channelId={channel.id} threadId={root.id} messages={replies} members={members} />
      </div>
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
      className="flex min-w-0 w-full flex-col bg-background @5xl/record-panel:w-96 @5xl/record-panel:shrink-0 @5xl/record-panel:border-l"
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
        <ChatDropZone>
          <ThreadMessages
            channel={channel}
            root={thread.data.root}
            replies={thread.data.replies}
            members={members}
          />
          {channel.membership && !channel.archivedAt && (
            <Composer
              channelId={channel.id}
              threadId={thread.data.root.id}
              placeholder={t('reply-placeholder', 'Reply…')}
              model={<ChannelModel channel={channel} />}
              focusOnOpen
            />
          )}
        </ChatDropZone>
      )}
    </aside>
  );
};

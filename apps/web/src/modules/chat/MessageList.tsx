import type { ChatChannel, ChatMessage } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { Button, cn, Spinner, useFormat } from 'erxes-ui';
import { isSameDay, isToday, isYesterday } from 'date-fns';
import { Fragment, type ReactNode, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import { ChannelIntro } from './ChannelIntro';
import { MessageItem } from './MessageItem';
import { useJumpTarget } from './messageJump';
import { useMemberMap } from './Reactions';
import { useReadBy } from './ReadMark';
import { TypingRow } from './TypingRow';
import { oldestFirst, useMarkRead, useMessages } from './useChat';

/** Messages this close together from the same writer read as one block. */
const GROUP_MS = 5 * 60_000;

/** How near the top (px) the reader gets before older messages load. */
const LOAD_OLDER_AT = 400;

const writerKey = (message: ChatMessage) =>
  message.userId ?? `${message.source}:${message.author?.name ?? ''}`;

const followsOn = (previous: ChatMessage | undefined, message: ChatMessage) =>
  Boolean(
    previous &&
    previous.kind === 'message' &&
    message.kind === 'message' &&
    !previous.automationName &&
    !message.automationName &&
    writerKey(previous) === writerKey(message) &&
    isSameDay(new Date(previous.createdAt), new Date(message.createdAt)) &&
    new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime() < GROUP_MS,
  );

const isNewDay = (previous: ChatMessage | undefined, message: ChatMessage) =>
  !previous || !isSameDay(new Date(previous.createdAt), new Date(message.createdAt));

const PillDivider = ({ children }: { children: ReactNode }) => (
  <div className="relative flex items-center justify-center px-8 py-3">
    <span className="absolute inset-x-5 top-1/2 h-px bg-border" />
    <span className="relative flex max-w-full items-center gap-1.5 rounded-full border bg-background px-3 py-0.5 text-xs font-medium text-foreground shadow-xs">
      {children}
    </span>
  </div>
);

const useDayLabel = () => {
  const { t } = useTranslation('chat');
  const format = useFormat();

  return (at: string) => {
    const date = new Date(at);

    if (isToday(date)) return t('today', 'Today');

    if (isYesterday(date)) return t('yesterday', 'Yesterday');

    return format.date(date, 'EEEE, MMMM d');
  };
};

const AutomationDivider = lazyNamed(() => import('./AutomationDivider'), 'AutomationDivider');

const DayDivider = ({ at }: { at: string }) => {
  const dayLabel = useDayLabel();

  return <PillDivider>{dayLabel(at)}</PillDivider>;
};

const MessageDivider = ({ message, newDay }: { message: ChatMessage; newDay: boolean }) => {
  const dayLabel = useDayLabel();

  if (message.automationName) {
    const day = newDay ? dayLabel(message.createdAt) : undefined;

    return (
      <Suspense fallback={<PillDivider>{message.automationName}</PillDivider>}>
        <AutomationDivider
          name={message.automationName}
          schedule={message.automationSchedule}
          dayLabel={day}
        />
      </Suspense>
    );
  }

  return newDay ? <DayDivider at={message.createdAt} /> : null;
};

const NewDivider = () => {
  const { t } = useTranslation('chat');

  return (
    <div className="flex items-center gap-2 px-5 py-1">
      <span className="h-px flex-1 bg-destructive/60" />
      <span className="text-2xs font-semibold tracking-wide text-destructive-text uppercase">
        {t('new-messages', 'New')}
      </span>
    </div>
  );
};

const Failed = ({ error, onRetry }: { error: unknown; onRetry: () => void }) => {
  const { t } = useTranslation('chat');

  return (
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 p-6">
      <p className="text-sm text-destructive-text">{messageOf(error)}</p>
      <Button variant="outline" onClick={onRetry}>
        {t('retry', 'Try again')}
      </Button>
    </div>
  );
};

/** Marks the conversation read when its newest message changes while it is open. */
const useReadMark = (channel: ChatChannel, newestId: string | undefined) => {
  const markRead = useMarkRead();
  const joined = Boolean(channel.membership);
  const { mutate } = markRead;

  useEffect(() => {
    if (joined && newestId) mutate({ id: channel.id });
  }, [channel.id, joined, newestId, mutate]);
};

/**
 * Where "new" starts: after the last read as the conversation was opened, kept while it stays open.
 * What arrives while the reader looks on is not new.
 */
const useFirstUnread = (channel: ChatChannel, messages: ChatMessage[], isLoaded: boolean) => {
  const [readUpTo] = useState(() => channel.membership?.lastReadAt ?? null);
  const [openedAt, setOpenedAt] = useState<string | null>(null);

  if (isLoaded && openedAt === null) setOpenedAt(messages.at(-1)?.createdAt ?? '');

  return readUpTo && openedAt
    ? messages.find(
        (message) =>
          message.createdAt > readUpTo &&
          message.createdAt <= openedAt &&
          message.kind === 'message' &&
          message.userId !== null,
      )?.id
    : undefined;
};

/** A conversation's messages, newest at the bottom, older ones loading as the reader scrolls up. */
export const MessageList = ({
  channel,
  highlightId,
  onOpenThread,
  intro = <ChannelIntro channel={channel} />,
  doing,
  offer,
}: {
  channel: ChatChannel;
  highlightId: string | null;
  onOpenThread: (id: string) => void;
  /** What stands above the first message. */
  intro?: ReactNode;
  /** What the AI employee of a direct chat does while it writes. */
  doing?: ReactNode;
  /** What it offers under its last answer. */
  offer?: ReactNode;
}) => {
  const { t } = useTranslation('chat');
  const members = useMemberMap();
  const query = useMessages(channel.id);
  const messages = oldestFirst(query.data?.pages);
  const firstUnread = useFirstUnread(channel, messages, query.isSuccess);
  const readBy = useReadBy(channel);

  const target = useJumpTarget(
    channel.id,
    messages.map(({ id }) => id),
    query,
  );

  useReadMark(channel, messages.at(-1)?.id);

  const onScroll = (element: HTMLDivElement) => {
    const fromTop = element.scrollHeight - element.clientHeight + element.scrollTop;

    if (fromTop < LOAD_OLDER_AT && query.hasNextPage && !query.isFetchingNextPage)
      void query.fetchNextPage();
  };

  if (query.isError) return <Failed error={query.error} onRetry={() => void query.refetch()} />;

  return (
    <div
      className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain"
      onScroll={(event) => onScroll(event.currentTarget)}
      role="log"
      aria-live="polite"
      aria-label={t('messages', 'Messages')}
    >
      <div className="flex flex-col pb-4 in-data-employee:mx-auto in-data-employee:w-full in-data-employee:max-w-3xl">
        {(query.isPending || query.isFetchingNextPage) && (
          <div className={cn('flex justify-center', query.isPending ? 'p-10' : 'p-3')}>
            <Spinner />
          </div>
        )}
        {!query.isPending && !query.hasNextPage && intro}
        {messages.map((message, index) => {
          const previous = messages[index - 1];
          const newDay = isNewDay(previous, message);
          const canReply = Boolean(channel.membership && !channel.archivedAt && channel.canPost);

          return (
            <Fragment key={message.id}>
              <MessageDivider message={message} newDay={newDay} />
              {message.id === firstUnread && <NewDivider />}
              <MessageItem
                message={message}
                grouped={!newDay && message.id !== firstUnread && followsOn(previous, message)}
                members={members}
                canManage={channel.canManage}
                channelKind={channel.kind}
                live={canReply && index === messages.length - 1}
                highlighted={message.id === highlightId || message.id === target}
                readBy={readBy(message)}
                onOpenThread={onOpenThread}
              />
            </Fragment>
          );
        })}
        <TypingRow channelId={channel.id} messages={messages} members={members} doing={doing} />
        {offer}
      </div>
    </div>
  );
};

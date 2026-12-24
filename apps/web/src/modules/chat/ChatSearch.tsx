import type { ChatChannel, ChatMessage } from '@erxes/core-contract';
import { memberQueries, messageOf, orpc } from '@erxes/core-contract/client';
import { IconUsersGroup } from '@tabler/icons-react';
import { skipToken, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Command, memberName, Spinner, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDebounce } from 'use-debounce';
import { forwardPaging } from '~/lib/cursorList';
import { useSession } from '~/modules/auth/session';
import { ChannelIcon } from './ChannelIcon';
import { useChatNav } from './chatState';
import { useJumpToMessage } from './messageJump';
import { PersonAvatar } from './PersonAvatar';
import { useBrief } from './Quote';
import { channelTitle, useChatAction } from './useChat';

/** Messages are searched from this many letters. */
const MIN_WORDS = 2;

/** The most conversations and teammates shown once something is typed. */
const MOST = 6;

const has = (text: string, words: string) =>
  text.toLocaleLowerCase().includes(words.toLocaleLowerCase());

/** Messages with the words in every conversation of the member's, newest first. */
const useFoundMessages = (typed: string) => {
  const [words] = useDebounce(typed, 250);

  return useInfiniteQuery(
    orpc.chatMessages.search.infiniteOptions({
      input:
        words.length < MIN_WORDS || typed.length < MIN_WORDS
          ? skipToken
          : (page) => ({ ...page, query: words }),
      ...forwardPaging(20),
    }),
  );
};

/** Teammates and AI employees by name, but those the member already has a direct chat with. */
const useFoundPeople = (typed: string, chats: ChatChannel[]) => {
  const { user } = useSession();
  const team = useQuery(memberQueries.team).data?.data ?? [];

  const known = new Set(
    chats.flatMap(({ kind, people }) => (kind === 'direct' ? people : [])).map(({ id }) => id),
  );

  return typed
    ? team
        .filter((member) => member.id !== user.id && member.kind !== 'bot' && !known.has(member.id))
        .filter((member) => has(memberName(member), typed))
        .slice(0, MOST)
    : [];
};

const ChatMark = ({ channel }: { channel: ChatChannel }) => {
  const person = channel.kind === 'direct' ? channel.people[0] : undefined;

  if (person) return <PersonAvatar person={person} face="xs" className="size-5" />;

  return channel.kind === 'channel' ? <ChannelIcon channel={channel} /> : <IconUsersGroup />;
};

const FoundMessage = ({
  message,
  where,
  onSelect,
}: {
  message: ChatMessage;
  where: string;
  onSelect: () => void;
}) => {
  const { t } = useTranslation('chat');
  const format = useFormat();
  const brief = useBrief();
  const who = message.person?.name ?? message.author?.name ?? t('someone', 'Someone');

  return (
    <Command.Item value={message.id} onSelect={onSelect} className="h-auto">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">
            <span className="font-semibold text-foreground">{who}</span> · {where}
          </span>
          <time dateTime={message.createdAt} className="shrink-0 tabular-nums">
            {format.relative(message.createdAt)}
          </time>
        </span>
        <span className="line-clamp-2">
          {brief({ body: message.body, voiceSeconds: message.voice?.seconds ?? null })}
        </span>
      </span>
    </Command.Item>
  );
};

type Go = (channelId: string, thread?: string | null) => void;

/** Teammates to write to: picking one opens the direct chat with them. */
const FoundPeople = ({ typed, chats, go }: { typed: string; chats: ChatChannel[]; go: Go }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();
  const people = useFoundPeople(typed, chats);

  const write = useMutation(
    orpc.chat.openDirect.mutationOptions({
      onSuccess: (channel) => {
        void refresh();
        go(channel.id);
      },
      onError: failed,
    }),
  );

  if (!people.length) return null;

  return (
    <Command.Group heading={t('people', 'People')}>
      {people.map((person) => (
        <Command.Item
          key={person.id}
          value={person.id}
          disabled={write.isPending}
          onSelect={() => write.mutate({ userIds: [person.id] })}
        >
          <PersonAvatar
            person={{ ...person, name: memberName(person) }}
            face="xs"
            className="size-5"
          />
          <span className="truncate">{memberName(person)}</span>
        </Command.Item>
      ))}
    </Command.Group>
  );
};

/** Messages with the words: picking one goes to it, or to its thread. */
const FoundMessages = ({
  found,
  whereOf,
  go,
}: {
  found: ReturnType<typeof useFoundMessages>;
  whereOf: (channelId: string) => string;
  go: Go;
}) => {
  const { t } = useTranslation('chat');
  const jump = useJumpToMessage();
  const messages = found.data?.pages.flatMap((page) => page.data) ?? [];

  const show = ({ id, channelId, threadId }: ChatMessage) => {
    if (!threadId) jump({ channelId, id });

    go(channelId, threadId);
  };

  if (!messages.length) return null;

  return (
    <Command.Group heading={t('messages', 'Messages')}>
      {messages.map((message) => (
        <FoundMessage
          key={message.id}
          message={message}
          where={whereOf(message.channelId)}
          onSelect={() => show(message)}
        />
      ))}
      {found.hasNextPage && (
        <Command.Item
          value="more"
          disabled={found.isFetchingNextPage}
          onSelect={() => void found.fetchNextPage()}
        >
          {t('show-more', 'Show more')}
        </Command.Item>
      )}
    </Command.Group>
  );
};

/** Finds a conversation, a teammate or words in a message, across all of the member's chat. */
export const ChatSearch = ({
  onOpenChange,
  channels,
}: {
  onOpenChange: (open: boolean) => void;
  channels: ChatChannel[];
}) => {
  const { t } = useTranslation('chat');
  const { openChannel } = useChatNav();
  const [text, setText] = useState('');
  const typed = text.trim();
  const titleOf = (channel: ChatChannel) => channelTitle(channel) || t('just-you', 'Just you');
  const named = channels.filter((channel) => has(titleOf(channel), typed));
  const chats = typed ? named.slice(0, MOST) : named;
  const found = useFoundMessages(typed);

  const go: Go = (channelId, thread = null) => {
    onOpenChange(false);
    openChannel(channelId, thread);
  };

  const whereOf = (channelId: string) => {
    const channel = channels.find(({ id }) => id === channelId);

    return channel ? titleOf(channel) : t('hidden-chat', 'Hidden chat');
  };

  return (
    <Command.Dialog
      open
      onOpenChange={onOpenChange}
      title={t('find', 'Search chats and messages')}
      shouldFilter={false}
      className="max-w-xl"
    >
      <Command.Input
        value={text}
        onValueChange={setText}
        placeholder={t('find-placeholder', 'Search chats, people and messages…')}
      />
      <Command.List className="max-h-96">
        {!found.isFetching && (
          <Command.Empty>{t('find-none', 'Nothing matches these words')}</Command.Empty>
        )}
        {chats.length > 0 && (
          <Command.Group heading={t('find-chats', 'Chats')}>
            {chats.map((channel) => (
              <Command.Item key={channel.id} value={channel.id} onSelect={() => go(channel.id)}>
                <ChatMark channel={channel} />
                <span className="truncate">{titleOf(channel)}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        <FoundPeople typed={typed} chats={channels} go={go} />
        <FoundMessages found={found} whereOf={whereOf} go={go} />
        {found.isLoading && <Spinner size="sm" className="mx-auto my-3" />}
        {found.isError && (
          <p role="alert" className="p-3 text-sm text-destructive-text">
            {messageOf(found.error)}
          </p>
        )}
      </Command.List>
    </Command.Dialog>
  );
};

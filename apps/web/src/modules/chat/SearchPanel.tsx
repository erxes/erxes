import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconSearch } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, InputGroup } from 'erxes-ui';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';
import { MessageItem } from './MessageItem';
import { PanelEmpty } from './PanelEmpty';
import { useMemberMap } from './Reactions';

/** Words shorter than this find too much to be useful. */
const MIN_WORDS = 2;

type SearchProps = {
  channel: ChatChannel;
  onOpenThread: (id: string) => void;
};

/** The conversation's messages with the words, newest first. */
const Found = ({ channel, onOpenThread, words }: SearchProps & { words: string }) => {
  const { t } = useTranslation('chat');
  const members = useMemberMap();

  const found = useInfiniteQuery(
    orpc.chatMessages.search.infiniteOptions({
      input: (page) => ({ ...page, query: words, channelId: channel.id }),
      ...forwardPaging(30),
    }),
  );

  return (
    <QueryState
      query={found}
      isEmpty={(result) => !result.pages[0]?.data.length}
      empty={
        <PanelEmpty
          icon={<IconSearch />}
          title={t('search-none', 'No message has these words')}
          hint={t('search-none-hint', 'Try another word, or a shorter part of it.')}
        />
      }
    >
      {(result) => (
        <div className="flex flex-col pb-3">
          {result.pages
            .flatMap((page) => page.data)
            .map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                grouped={false}
                members={members}
                canManage={channel.canManage}
                onOpenThread={() => onOpenThread(message.threadId ?? message.id)}
              />
            ))}
          {found.hasNextPage && (
            <Button
              variant="ghost"
              className="mx-4 mt-2"
              disabled={found.isFetchingNextPage}
              onClick={() => void found.fetchNextPage()}
            >
              {t('show-more', 'Show more')}
            </Button>
          )}
        </div>
      )}
    </QueryState>
  );
};

/** Finds messages in one conversation; opening one shows it with its thread. */
export const SearchPanel = ({ channel, onOpenThread }: SearchProps) => {
  const { t } = useTranslation('chat');
  const [text, setText] = useState('');
  const words = useDeferredValue(text.trim());
  const label = t('search-in-chat', 'Search in this chat');

  return (
    <div className="flex flex-col">
      <div className="p-3">
        <InputGroup>
          <InputGroup.Addon>
            <IconSearch className="size-4" />
          </InputGroup.Addon>
          <InputGroup.Input
            type="search"
            value={text}
            placeholder={label}
            aria-label={label}
            onChange={(event) => setText(event.target.value)}
          />
        </InputGroup>
      </div>
      {words.length < MIN_WORDS ? (
        <PanelEmpty
          icon={<IconSearch />}
          title={t('search-start', 'Find a message')}
          hint={t('search-start-hint', 'Type at least two letters of what was written here.')}
        />
      ) : (
        <Found channel={channel} onOpenThread={onOpenThread} words={words} />
      )}
    </div>
  );
};

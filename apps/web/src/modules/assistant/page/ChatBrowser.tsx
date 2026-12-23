import { IconPlus, IconSearch, IconX } from '@tabler/icons-react';
import { Button, InputGroup } from 'erxes-ui';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDebounce } from 'use-debounce';
import { lazyNamed } from '~/lib/lazyNamed';
import type { ChatListProps } from './ChatList';
import { RailSkeleton } from './RailSkeleton';

const ChatList = lazyNamed(() => import('./ChatList'), 'ChatList');

const SearchBox = ({
  value,
  focus,
  onChange,
}: {
  value: string;
  focus: boolean;
  onChange: (value: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);

  return (
    <InputGroup>
      <InputGroup.Addon>
        <IconSearch />
      </InputGroup.Addon>
      <InputGroup.Input
        ref={input}
        type="search"
        aria-label={t('search-history', 'Search conversations')}
        placeholder={t('search-history', 'Search conversations')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onChange('');
        }}
      />
      {value && (
        <InputGroup.Addon align="end">
          <Button
            variant="ghost"
            size="icon"
            tone="muted"
            aria-label={t('clear-search', 'Clear search')}
            onClick={() => onChange('')}
          >
            <IconX />
          </Button>
        </InputGroup.Addon>
      )}
    </InputGroup>
  );
};

/** New chat, a search that asks the server, and the chats `filter` keeps. */
export const ChatBrowser = ({
  focusSearch = false,
  onNewChat,
  ...list
}: Omit<ChatListProps, 'search'> & { focusSearch?: boolean; onNewChat?: () => void }) => {
  const { t } = useTranslation('assistant');
  const [text, setText] = useState('');
  const [search] = useDebounce(text.trim(), 250);

  return (
    <>
      {onNewChat && (
        <button
          type="button"
          onClick={onNewChat}
          className="group flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-full px-2 text-sm font-medium text-foreground transition-colors outline-none hover:bg-accent focus-visible:shadow-focus"
        >
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground text-background transition-transform group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
            <IconPlus aria-hidden className="size-3" />
          </span>
          {t('new-chat', 'New chat')}
        </button>
      )}
      <SearchBox value={text} focus={focusSearch} onChange={setText} />
      <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
        <Suspense fallback={<RailSkeleton />}>
          <ChatList {...list} search={search} />
        </Suspense>
      </div>
    </>
  );
};

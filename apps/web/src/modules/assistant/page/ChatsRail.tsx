import {
  IconArrowLeft,
  IconBrain,
  IconEdit,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconPlus,
  IconSearch,
  IconSettings,
  IconX,
} from '@tabler/icons-react';
import { Button, buttonVariants, cn, IconTip, InputGroup, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useDebounce } from 'use-debounce';
import { z } from 'zod';
import { lazyNamed } from '~/lib/lazyNamed';
import { AssistantAvatar } from '../AssistantAvatar';
import { IconAction } from '../IconAction';
import { useAssistantSettingsPath } from '../settingsPath';
import { paths } from '~/lib/paths';
import { RailSkeleton } from './RailSkeleton';

const ChatList = lazyNamed(() => import('./ChatList'), 'ChatList');

const railCollapsedState = stored({
  key: 'erxes:assistant:rail-collapsed',
  schema: z.boolean(),
  initial: false,
});

export interface RailProps {
  currentId: string | null;
  onDeleted: (threadId: string) => void;
  onBack: () => void;
  onNewChat: () => void;
  onOpen: () => void;
}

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

const RailLink = ({
  compact,
  to,
  label,
  icon: Icon,
}: {
  compact: boolean;
  to: string;
  label: string;
  icon: typeof IconSettings;
}) =>
  compact ? (
    <IconTip label={label}>
      <Link
        to={to}
        aria-label={label}
        className={buttonVariants({ variant: 'ghost', tone: 'muted', size: 'icon' })}
      >
        <Icon />
      </Link>
    </IconTip>
  ) : (
    <Link
      to={to}
      className={cn(buttonVariants({ variant: 'ghost', tone: 'muted' }), 'w-full justify-start')}
    >
      <Icon />
      {label}
    </Link>
  );

const SettingsLinks = ({ compact }: { compact: boolean }) => {
  const { t } = useTranslation('assistant');
  const settingsPath = useAssistantSettingsPath();

  return (
    <>
      <RailLink
        compact={compact}
        to={paths.settings.assistantMemory}
        label={t('memory-and-skills', 'Memory & skills')}
        icon={IconBrain}
      />
      <RailLink
        compact={compact}
        to={settingsPath}
        label={t('open-settings', 'Assistant settings')}
        icon={IconSettings}
      />
    </>
  );
};

const CollapsedRail = ({
  onBack,
  onNewChat,
  onExpand,
}: Pick<RailProps, 'onBack' | 'onNewChat'> & { onExpand: (search: boolean) => void }) => {
  const { t } = useTranslation('assistant');

  return (
    <nav
      aria-label={t('history', 'Conversations')}
      className="flex w-12 shrink-0 flex-col items-center gap-1 border-r bg-sidebar py-2"
    >
      <IconAction label={t('back', 'Back')} onClick={onBack}>
        <IconArrowLeft />
      </IconAction>
      <IconAction label={t('show-chats', 'Show chats')} onClick={() => onExpand(false)}>
        <IconLayoutSidebarLeftExpand />
      </IconAction>
      <IconAction label={t('new-chat', 'New chat')} onClick={onNewChat}>
        <IconEdit />
      </IconAction>
      <IconAction
        label={t('search-history', 'Search conversations')}
        onClick={() => onExpand(true)}
      >
        <IconSearch />
      </IconAction>
      <span className="flex-1" />
      <SettingsLinks compact />
    </nav>
  );
};

/** The page's chats: back, new chat, a search that asks the server, the list and settings. */
export const RailContent = ({
  currentId,
  onDeleted,
  onBack,
  onNewChat,
  onOpen,
  onCollapse,
  focusSearch,
}: RailProps & { onCollapse?: () => void; focusSearch: boolean }) => {
  const { t } = useTranslation('assistant');
  const [text, setText] = useState('');
  const [search] = useDebounce(text.trim(), 250);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-2">
      <div className="flex items-center gap-1">
        <IconTip label={t('back', 'Back')}>
          <Button
            variant="ghost"
            size="icon"
            tone="muted"
            aria-label={t('back', 'Back')}
            onClick={onBack}
          >
            <IconArrowLeft />
          </Button>
        </IconTip>
        <AssistantAvatar size={22} state="idle" label={t('title', 'Assistant')} />
        <span className="flex-1 truncate pl-1 text-sm font-semibold">
          {t('title', 'Assistant')}
        </span>
        {onCollapse && (
          <IconTip label={t('hide-chats', 'Hide chats')}>
            <Button
              variant="ghost"
              size="icon"
              tone="muted"
              aria-label={t('hide-chats', 'Hide chats')}
              onClick={onCollapse}
            >
              <IconLayoutSidebarLeftCollapse />
            </Button>
          </IconTip>
        )}
      </div>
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
      <SearchBox value={text} focus={focusSearch} onChange={setText} />
      <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">
        <Suspense fallback={<RailSkeleton />}>
          <ChatList search={search} currentId={currentId} onDeleted={onDeleted} onOpen={onOpen} />
        </Suspense>
      </div>
      <div className="border-t pt-2">
        <SettingsLinks compact={false} />
      </div>
    </div>
  );
};

/** The rail beside the chat on a wide screen; it folds to a strip of icons. */
export const ChatsRail = (props: RailProps) => {
  const { t } = useTranslation('assistant');
  const [collapsed, setCollapsed] = useAtom(railCollapsedState);
  const [focusSearch, setFocusSearch] = useState(false);

  if (collapsed) {
    return (
      <CollapsedRail
        onBack={props.onBack}
        onNewChat={props.onNewChat}
        onExpand={(search) => {
          setFocusSearch(search);
          setCollapsed(false);
        }}
      />
    );
  }

  return (
    <nav
      aria-label={t('history', 'Conversations')}
      className="flex w-72 shrink-0 flex-col border-r bg-sidebar"
    >
      <RailContent {...props} focusSearch={focusSearch} onCollapse={() => setCollapsed(true)} />
    </nav>
  );
};

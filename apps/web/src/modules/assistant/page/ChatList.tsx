import type { AssistantThread } from '@erxes/core-contract';
import { IconDots, IconHistory, IconMessages, IconSearch } from '@tabler/icons-react';
import { isToday } from 'date-fns';
import { Button, cn, ContextMenu, DropdownMenu, Empty, useFormat } from 'erxes-ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AgentTile } from '../AgentParts';
import { agentRefOf, useChatAgent } from '../chatAgent';
import {
  HistoryFailed,
  PERIODS,
  periodOf,
  type ThreadFilter,
  usePeriodHeadings,
  useThreadPages,
} from '../HistoryDialog';
import { ParticipantFaces } from '../ParticipantFaces';
import {
  type ThreadActionsApi,
  ThreadMenuItems,
  type ThreadMenuParts,
  useThreadActions,
} from '../ThreadActions';
import { threadTitle } from '../useThread';
import { RailSkeleton } from './RailSkeleton';
import { RenameInput } from './RenameInput';

/** When a chat was last active: the time, after the day unless today. Its row's menu covers it. */
const ChatTime = ({ at }: { at: string }) => {
  const { time, date } = useFormat();

  return (
    <time
      dateTime={at}
      className="shrink-0 text-2xs text-muted-foreground tabular-nums transition-opacity group-focus-within/row:opacity-0 group-hover/row:opacity-0 group-has-data-popup-open/row:opacity-0"
    >
      {isToday(new Date(at)) ? time(at) : date(at, 'MMM d, p')}
    </time>
  );
};

/** The row's actions, under a button that shows on hover and focus. */
const RowMenu = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation('assistant');

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        aria-label={t('actions', 'Conversation actions')}
        className="absolute top-0.5 right-0.5 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
        render={<Button variant="ghost" size="icon" tone="muted" />}
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" className="min-w-48">
        {children}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

const ChatRow = ({
  thread,
  to,
  current,
  showTime,
  actions,
  onOpen,
}: {
  thread: AssistantThread;
  to: string;
  current: boolean;
  showTime: boolean;
  actions: ThreadActionsApi;
  onOpen: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const [renaming, setRenaming] = useState(false);
  const agent = useChatAgent(agentRefOf(thread));
  const title = threadTitle(thread, t);
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (current) link.current?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  if (renaming) {
    return (
      <li>
        <RenameInput
          thread={thread}
          onDone={() => setRenaming(false)}
          onSave={(next) => actions.rename(thread, next)}
        />
      </li>
    );
  }

  const items = (menu: ThreadMenuParts) => (
    <ThreadMenuItems
      menu={menu}
      thread={thread}
      actions={actions}
      onRename={() => setRenaming(true)}
    />
  );

  return (
    <li className="group/row relative">
      <ContextMenu>
        <ContextMenu.Trigger>
          <Link
            ref={link}
            to={to}
            aria-current={current ? 'page' : undefined}
            onClick={onOpen}
            className={cn(
              'relative flex h-8 min-w-0 items-center gap-2 rounded-md pl-3 text-sm text-muted-foreground outline-none hover:bg-accent/60 hover:text-foreground focus-visible:shadow-focus',
              showTime ? 'pr-3' : 'pr-9',
              current &&
                'bg-accent font-medium text-foreground before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary hover:bg-accent',
            )}
          >
            {agent && <AgentTile agent={agent} size="sm" />}
            <span className="min-w-0 flex-1 truncate">{title}</span>
            {thread.participants.length > 0 && (
              <ParticipantFaces people={thread.participants} max={3} className="size-4" />
            )}
            {showTime && <ChatTime at={thread.updatedAt} />}
          </Link>
        </ContextMenu.Trigger>
        <ContextMenu.Content className="min-w-48">{items(ContextMenu)}</ContextMenu.Content>
      </ContextMenu>
      <RowMenu>{items(DropdownMenu)}</RowMenu>
    </li>
  );
};

const Nothing = ({ searching }: { searching: boolean }) => {
  const { t } = useTranslation('assistant');
  const Glyph = searching ? IconSearch : IconMessages;

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">
          <Glyph />
        </Empty.Media>
        <Empty.Title>
          {searching
            ? t('no-match', 'No conversation matches.')
            : t('no-history', 'No conversations yet.')}
        </Empty.Title>
      </Empty.Header>
    </Empty>
  );
};

export interface ChatListProps {
  search: string;
  filter: ThreadFilter;
  /** Where a chat opens: the assistant's page, or its AI employee's. */
  pathOf: (threadId: string) => string;
  currentId: string | null;
  /** Says when each was last active: a workflow's runs all have its name. */
  showTime?: boolean;
  onDeleted: (threadId: string) => void;
  onOpen: () => void;
}

/** The chats `filter` keeps of those the member sees, grouped by when they were last active, or the matches of a search. */
export const ChatList = ({
  search,
  filter,
  pathOf,
  currentId,
  showTime = false,
  onDeleted,
  onOpen,
}: ChatListProps) => {
  const { t } = useTranslation('assistant');
  const query = useThreadPages(search, filter);
  const headings = usePeriodHeadings();
  const actions = useThreadActions(onDeleted);
  const threads = query.data?.pages.flatMap((page) => page.data) ?? [];

  if (query.isPending) return <RailSkeleton />;

  if (query.isError) return <HistoryFailed onRetry={() => void query.refetch()} />;

  if (!threads.length) return <Nothing searching={search !== ''} />;

  const groups = search
    ? [{ key: 'results', heading: t('search-results', 'Results'), threads }]
    : PERIODS.map((period) => ({
        key: period,
        heading: headings[period],
        threads: threads.filter((thread) => periodOf(thread) === period),
      }));

  return (
    <div className="flex flex-col gap-4 pb-2">
      {groups.map((group) =>
        group.threads.length ? (
          <section key={group.key} aria-label={group.heading} className="flex flex-col gap-px">
            <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">{group.heading}</h3>
            <ul className="flex flex-col gap-px">
              {group.threads.map((thread) => (
                <ChatRow
                  key={thread.id}
                  thread={thread}
                  to={pathOf(thread.id)}
                  current={thread.id === currentId}
                  showTime={showTime}
                  actions={actions}
                  onOpen={onOpen}
                />
              ))}
            </ul>
          </section>
        ) : null,
      )}
      {query.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          tone="muted"
          className="justify-start"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          <IconHistory />
          {t('load-more', 'Show older conversations')}
        </Button>
      )}
    </div>
  );
};

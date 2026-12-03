import type { AssistantThread } from '@erxes/core-contract';
import { IconDots, IconHistory, IconMessages, IconSearch } from '@tabler/icons-react';
import { Button, cn, ContextMenu, DropdownMenu, Empty, Input, Skeleton } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AgentTile } from '../AgentParts';
import { agentRefOf, useChatAgent } from '../chatAgent';
import {
  HistoryFailed,
  PERIODS,
  periodOf,
  usePeriodHeadings,
  useThreadPages,
} from '../HistoryDialog';
import { type ThreadActionsApi, ThreadMenuItems, type ThreadMenuParts } from '../ThreadActions';
import { threadTitle } from '../useThread';

export const RenameInput = ({
  thread,
  onDone,
  onSave,
}: {
  thread: AssistantThread;
  onDone: () => void;
  onSave: (title: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const [title, setTitle] = useState(() => threadTitle(thread, t));
  const input = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);

  useEffect(() => input.current?.select(), []);

  return (
    <Input
      ref={input}
      aria-label={t('title-label', 'Title')}
      value={title}
      maxLength={120}
      className="h-8"
      onChange={(event) => setTitle(event.target.value)}
      onBlur={() => {
        const next = title.trim();

        if (!cancelled.current && next && next !== thread.title) onSave(next);

        onDone();
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;

        if (event.key === 'Escape') cancelled.current = true;

        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
      }}
    />
  );
};

const ChatRow = ({
  thread,
  current,
  actions,
  onOpen,
}: {
  thread: AssistantThread;
  current: boolean;
  actions: ThreadActionsApi;
  onOpen: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const [renaming, setRenaming] = useState(false);
  const agent = useChatAgent(agentRefOf(thread));
  const title = threadTitle(thread, t);
  const menuLabel = t('actions', 'Conversation actions');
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
            to={paths.assistantThread(thread.id)}
            aria-current={current ? 'page' : undefined}
            onClick={onOpen}
            className={cn(
              'relative flex h-8 min-w-0 items-center gap-2 rounded-md pr-9 pl-3 text-sm text-muted-foreground outline-none hover:bg-accent/60 hover:text-foreground focus-visible:shadow-focus',
              current &&
                'bg-accent font-medium text-foreground before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary hover:bg-accent',
            )}
          >
            {agent && <AgentTile agent={agent} size="sm" />}
            <span className="min-w-0 flex-1 truncate">{title}</span>
          </Link>
        </ContextMenu.Trigger>
        <ContextMenu.Content className="min-w-48">{items(ContextMenu)}</ContextMenu.Content>
      </ContextMenu>
      <DropdownMenu>
        <DropdownMenu.Trigger
          aria-label={menuLabel}
          className="absolute top-0.5 right-0.5 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
          render={<Button variant="ghost" size="icon" tone="muted" />}
        >
          <IconDots />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="start" className="min-w-48">
          {items(DropdownMenu)}
        </DropdownMenu.Content>
      </DropdownMenu>
    </li>
  );
};

const Loading = () => (
  <div className="flex flex-col gap-2 px-2 pt-2">
    <Skeleton className="h-4 w-20" />
    <Skeleton className="h-6 w-full" />
    <Skeleton className="h-6 w-4/5" />
    <Skeleton className="h-6 w-3/5" />
  </div>
);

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

/** The member's chats, grouped by when they were last active, or the matches of a search. */
export const ChatList = ({
  search,
  currentId,
  actions,
  onOpen,
}: {
  search: string;
  currentId: string | null;
  actions: ThreadActionsApi;
  onOpen: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const query = useThreadPages(search);
  const headings = usePeriodHeadings();
  const threads = query.data?.pages.flatMap((page) => page.data) ?? [];

  if (query.isPending) return <Loading />;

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
                  current={thread.id === currentId}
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

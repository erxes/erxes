import type { ChatCategory, ChatChannel } from '@erxes/core-contract';
import { memberQueries, orpc } from '@erxes/core-contract/client';
import { IconCompass, IconPlus, IconUsersGroup } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { cn, IconTip, isAiMember, memberName, Sidebar } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import {
  CategoryNameDialog,
  CategorySection,
  MoveToCategory,
  type Naming,
  NewCategoryButton,
} from './categories';
import { ChannelIcon } from './ChannelIntro';
import { useChatNav } from './chatState';
import { channelTitle, useCategories, useChatAction } from './useChat';

const ConversationMark = ({ channel }: { channel: ChatChannel }) => {
  if (channel.kind === 'channel') return <ChannelIcon channel={channel} />;

  if (channel.kind === 'group') return <IconUsersGroup />;

  const person = channel.people[0];

  return (
    <UserAvatar
      name={person?.name ?? person?.email ?? '?'}
      src={person?.avatarUrl}
      ai={person?.kind === 'agent'}
      className="size-4"
    />
  );
};

const byName = (a: ChatChannel, b: ChatChannel) => channelTitle(a).localeCompare(channelTitle(b));

/**
 * The list's sections: starred first, then each of the member's categories (channels by name,
 * then direct conversations), then the rest as Channels and Direct messages.
 */
const grouped = (channels: ChatChannel[], categories: ChatCategory[]) => {
  const own = new Set(categories.map((category) => category.id));
  const starred = channels.filter((channel) => channel.membership?.starred);
  const filed = new Map<string, ChatChannel[]>();
  const loose: ChatChannel[] = [];

  for (const channel of channels) {
    const categoryId = channel.membership?.categoryId;

    if (channel.membership?.starred) continue;

    if (categoryId && own.has(categoryId))
      filed.set(categoryId, [...(filed.get(categoryId) ?? []), channel]);
    else loose.push(channel);
  }

  for (const [id, list] of filed)
    filed.set(id, [
      ...list.filter((channel) => channel.kind === 'channel').toSorted(byName),
      ...list.filter((channel) => channel.kind !== 'channel'),
    ]);

  return {
    starred,
    filed,
    rooms: loose.filter((channel) => channel.kind === 'channel').toSorted(byName),
    direct: loose.filter((channel) => channel.kind !== 'channel'),
  };
};

/** The member's categories, each with the conversations filed under it. */
const Categories = ({
  categories,
  filed,
  row,
  onRename,
}: {
  categories: ChatCategory[];
  filed: Map<string, ChatChannel[]>;
  row: (channel: ChatChannel) => ReactNode;
  onRename: (category: ChatCategory) => void;
}) =>
  categories.map((category) => {
    const inIt = filed.get(category.id) ?? [];

    return (
      <CategorySection
        key={category.id}
        category={category}
        categories={categories}
        empty={!inIt.length}
        onRename={() => onRename(category)}
      >
        {inIt.map(row)}
      </CategorySection>
    );
  });

/** Unread marks give way to the row's menu while it's pointed at. */
const BADGE = 'group-focus-within/menu-item:opacity-0 group-hover/menu-item:opacity-0';

const ConversationRow = ({
  channel,
  active,
  onOpen,
  menu,
}: {
  channel: ChatChannel;
  active: boolean;
  onOpen: () => void;
  menu: ReactNode;
}) => {
  const { t } = useTranslation('chat');
  const unread = channel.unreadCount > 0 || channel.mentionCount > 0;
  const title = channelTitle(channel) || t('just-you', 'Just you');

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        isActive={active}
        aria-current={active ? 'page' : undefined}
        onClick={onOpen}
      >
        <ConversationMark channel={channel} />
        <span
          className={cn(
            'min-w-0 flex-1 truncate',
            // Room for the unread badge, which sits over the row's right end.
            unread ? 'pr-5 font-semibold text-foreground' : 'text-muted-foreground',
            channel.archivedAt && 'line-through',
          )}
        >
          {title}
        </span>
      </Sidebar.MenuButton>
      {channel.mentionCount > 0 && (
        <Sidebar.MenuBadge className={BADGE}>
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-2xs font-semibold text-destructive-foreground">
            {channel.mentionCount}
          </span>
        </Sidebar.MenuBadge>
      )}
      {channel.mentionCount === 0 && channel.unreadCount > 0 && (
        <Sidebar.MenuBadge className={BADGE}>
          <span className="size-2 rounded-full bg-primary" />
        </Sidebar.MenuBadge>
      )}
      {menu}
    </Sidebar.MenuItem>
  );
};

const Section = ({
  label,
  action,
  children,
}: {
  label: string;
  action?: { label: string; onClick: () => void };
  children: ReactNode;
}) => (
  <Sidebar.Group>
    <Sidebar.GroupLabel>{label}</Sidebar.GroupLabel>
    {action && (
      <IconTip label={action.label}>
        <Sidebar.GroupAction aria-label={action.label} onClick={action.onClick}>
          <IconPlus />
        </Sidebar.GroupAction>
      </IconTip>
    )}
    <Sidebar.GroupContent>
      <Sidebar.Menu>{children}</Sidebar.Menu>
    </Sidebar.GroupContent>
  </Sidebar.Group>
);

/** AI employees on the team: one click opens a direct conversation with each. */
const AgentsSection = () => {
  const { t } = useTranslation('chat');
  const { openChannel } = useChatNav();
  const { refresh, failed } = useChatAction();
  const team = useQuery(memberQueries.team);
  const agents = (team.data?.data ?? []).filter((member) => member.kind === 'agent');

  const open = useMutation(
    orpc.chat.openDirect.mutationOptions({
      onSuccess: (channel) => {
        void refresh();
        openChannel(channel.id);
      },
      onError: failed,
    }),
  );

  if (!agents.length) return null;

  return (
    <Section label={t('ai-employees', 'AI employees')}>
      {agents.map((agent) => (
        <Sidebar.MenuItem key={agent.id}>
          <Sidebar.MenuButton onClick={() => open.mutate({ userIds: [agent.id] })}>
            <UserAvatar
              name={memberName(agent)}
              src={agent.avatarUrl}
              ai={isAiMember(agent)}
              className="size-4"
            />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {memberName(agent)}
            </span>
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      ))}
    </Section>
  );
};

/** The member's conversations: starred, channels, direct messages and AI employees. */
export const ConversationList = ({
  channels,
  onCreateChannel,
  onNewMessage,
  onBrowse,
}: {
  channels: ChatChannel[];
  onCreateChannel: () => void;
  onNewMessage: () => void;
  onBrowse: () => void;
}) => {
  const { t } = useTranslation('chat');
  const { channelId, openChannel } = useChatNav();
  const categories = useCategories().data?.data ?? [];
  const [naming, setNaming] = useState<Naming>(null);
  const { starred, filed, rooms, direct } = grouped(channels, categories);

  const row = (channel: ChatChannel) => (
    <ConversationRow
      key={channel.id}
      channel={channel}
      active={channel.id === channelId}
      onOpen={() => openChannel(channel.id)}
      menu={
        <MoveToCategory
          channel={channel}
          categories={categories}
          onNew={() => setNaming({ fileChannelId: channel.id })}
        />
      }
    />
  );

  return (
    <>
      {starred.length > 0 && <Section label={t('starred', 'Starred')}>{starred.map(row)}</Section>}
      <Categories
        categories={categories}
        filed={filed}
        row={row}
        onRename={(category) => setNaming({ category })}
      />
      <Section
        label={t('channels', 'Channels')}
        action={{ label: t('create-channel', 'Create a channel'), onClick: onCreateChannel }}
      >
        {rooms.map(row)}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton onClick={onBrowse}>
            <IconCompass />
            <span className="text-muted-foreground">{t('browse', 'Browse channels')}</span>
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      </Section>
      <Section
        label={t('direct-messages', 'Direct messages')}
        action={{ label: t('new-message', 'New message'), onClick: onNewMessage }}
      >
        {direct.map(row)}
        {!direct.length && (
          <Sidebar.MenuItem>
            <Sidebar.MenuButton onClick={onNewMessage}>
              <IconPlus />
              <span className="text-muted-foreground">{t('new-message', 'New message')}</span>
            </Sidebar.MenuButton>
          </Sidebar.MenuItem>
        )}
      </Section>
      <AgentsSection />
      <NewCategoryButton onNew={() => setNaming({ fileChannelId: null })} />
      {/* Keyed so each opening starts from its own name. */}
      <CategoryNameDialog
        key={naming && 'category' in naming ? naming.category.id : 'new'}
        naming={naming}
        onClose={() => setNaming(null)}
      />
    </>
  );
};

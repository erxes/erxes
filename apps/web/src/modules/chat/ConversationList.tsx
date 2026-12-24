import type { ChatCategory, ChatChannel } from '@erxes/core-contract';
import { memberQueries, orpc } from '@erxes/core-contract/client';
import { IconBellOff, IconCompass, IconPlus, IconUsersGroup } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { cn, IconTip, memberName, Sidebar } from 'erxes-ui';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { fileDownloadUrl } from '~/lib/files';
import { CategoryNameDialog, CategorySection, type Naming, NewCategoryButton } from './categories';
import { ChannelIcon } from './ChannelIcon';
import { ConversationMenu } from './ConversationMenu';
import { HiddenChats } from './HiddenChats';
import { isMuted } from './useConversation';
import { useChatNav } from './chatState';
import { PersonAvatar } from './PersonAvatar';
import { RowName, UnreadBadge } from './UnreadBadge';
import { channelTitle, useCategories, useChatAction } from './useChat';

/** A person as a row's icon. The box gives an AI employee's 20px face an icon's width. */
const PersonMark = ({ person }: { person: ComponentProps<typeof PersonAvatar>['person'] }) => (
  <span className="flex size-4 shrink-0 items-center justify-center">
    <PersonAvatar person={person} face="xs" className="size-4" />
  </span>
);

const ConversationMark = ({ channel }: { channel: ChatChannel }) => {
  if (channel.photoFileId)
    return (
      <UserAvatar
        name={channelTitle(channel)}
        src={fileDownloadUrl(channel.photoFileId)}
        className="size-4 shrink-0"
      />
    );

  if (channel.kind === 'channel') return <ChannelIcon channel={channel} />;

  if (channel.kind === 'group') return <IconUsersGroup />;

  const person = channel.people[0];

  return person ? (
    <PersonMark person={person} />
  ) : (
    <UserAvatar name="?" className="size-4 shrink-0" />
  );
};

const byName = (a: ChatChannel, b: ChatChannel) => channelTitle(a).localeCompare(channelTitle(b));

/**
 * The list's sections: pinned (`starred`) first, then each of the member's categories (channels by name,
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
  const title = channelTitle(channel) || t('just-you', 'Just you');

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        isActive={active}
        aria-current={active ? 'page' : undefined}
        onClick={onOpen}
      >
        <ConversationMark channel={channel} />
        <RowName
          channel={channel}
          className={cn('text-muted-foreground', channel.archivedAt && 'line-through')}
        >
          {title}
        </RowName>
        {isMuted(channel) && (
          <IconBellOff
            aria-label={t('muted', 'Muted')}
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        )}
      </Sidebar.MenuButton>
      <UnreadBadge channel={channel} className={BADGE} />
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
            <PersonMark person={{ ...agent, name: memberName(agent) }} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {memberName(agent)}
            </span>
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      ))}
    </Section>
  );
};

/** The member's conversations: pinned, channels, direct messages and AI employees. */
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
        <ConversationMenu
          channel={channel}
          categories={categories}
          onNew={() => setNaming({ fileChannelId: channel.id })}
        />
      }
    />
  );

  return (
    <>
      {starred.length > 0 && (
        <Section label={t('pinned-chats', 'Pinned')}>{starred.map(row)}</Section>
      )}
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
      <HiddenChats />
      {/* Keyed so each opening starts from its own name. */}
      <CategoryNameDialog
        key={naming && 'category' in naming ? naming.category.id : 'new'}
        naming={naming}
        onClose={() => setNaming(null)}
      />
    </>
  );
};

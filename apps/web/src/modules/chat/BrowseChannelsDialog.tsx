import type { ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconSearch, IconUsers } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Dialog, Empty, InputGroup, Spinner } from 'erxes-ui';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { ChannelIcon } from './ChannelIntro';
import { useChatAction } from './useChat';

/** A search box with a magnifier, for lists of channels and people. */
const SearchField = ({
  value,
  label,
  onChange,
}: {
  value: string;
  label: string;
  onChange: (value: string) => void;
}) => (
  <InputGroup>
    <InputGroup.Addon>
      <IconSearch className="size-4" />
    </InputGroup.Addon>
    <InputGroup.Input
      type="search"
      value={value}
      placeholder={label}
      aria-label={label}
      onChange={(event) => onChange(event.target.value)}
    />
  </InputGroup>
);

const ChannelRow = ({
  channel,
  joining,
  onOpen,
  onJoin,
}: {
  channel: ChatChannel;
  joining: boolean;
  onOpen: () => void;
  onJoin: () => void;
}) => {
  const { t } = useTranslation('chat');
  const about = channel.topic ?? channel.description;

  return (
    <div className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-accent">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <ChannelIcon channel={channel} className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold text-foreground">{channel.name}</span>
        <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
          <IconUsers className="size-3 shrink-0" />
          {t('member-count', '{{count}} members', { count: channel.memberCount })}
          {about && <span className="truncate">· {about}</span>}
        </span>
      </div>
      {channel.membership ? (
        <Button variant="ghost" size="sm" onClick={onOpen}>
          {t('open', 'Open')}
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled={joining} onClick={onJoin}>
          {t('join', 'Join')}
        </Button>
      )}
    </div>
  );
};

const NoChannels = ({ onCreate }: { onCreate: () => void }) => {
  const { t } = useTranslation('chat');

  return (
    <Empty>
      <Empty.Header>
        <Empty.Title>{t('browse-none', 'No channels found')}</Empty.Title>
        <Empty.Description>{t('browse-none-hint', 'Start one for your team.')}</Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <Button variant="outline" onClick={onCreate}>
          {t('create-channel', 'Create a channel')}
        </Button>
      </Empty.Content>
    </Empty>
  );
};

/** Public channels the member may find: search them, open the joined ones, join the rest. */
export const BrowseChannelsDialog = ({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: () => void;
}) => {
  const { t } = useTranslation('chat');
  const navigate = useNavigate();
  const { refresh, failed } = useChatAction();
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search.trim());

  const channels = useQuery(
    orpc.chat.browse.queryOptions({ input: { search: deferred || undefined }, enabled: open }),
  );

  const go = (id: string) => {
    onOpenChange(false);
    void navigate(paths.chat.channel(id));
  };

  const join = useMutation(
    orpc.chat.join.mutationOptions({
      onSuccess: (channel) => {
        void refresh();
        go(channel.id);
      },
      onError: failed,
    }),
  );

  const list = channels.data?.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="sm:max-w-xl">
        <Dialog.Header>
          <Dialog.Title>{t('browse', 'Browse channels')}</Dialog.Title>
          <Dialog.Description>
            {t('browse-hint', 'Every public channel you can join.')}
          </Dialog.Description>
        </Dialog.Header>
        <SearchField
          value={search}
          label={t('browse-search', 'Search channels')}
          onChange={setSearch}
        />
        <div className="-mx-2 flex max-h-96 min-h-40 flex-col overflow-y-auto">
          {channels.isPending && <Spinner className="m-6 self-center" />}
          {channels.isError && (
            <p role="alert" className="p-3 text-sm text-destructive-text">
              {messageOf(channels.error)}
            </p>
          )}
          {channels.isSuccess && !list.length && <NoChannels onCreate={onCreate} />}
          {list.map((channel) => (
            <ChannelRow
              key={channel.id}
              channel={channel}
              joining={join.isPending}
              onOpen={() => go(channel.id)}
              onJoin={() => join.mutate({ id: channel.id })}
            />
          ))}
        </div>
      </Dialog.Content>
    </Dialog>
  );
};

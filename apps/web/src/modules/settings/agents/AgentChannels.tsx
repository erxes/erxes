import type { ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconPlus, IconX } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, cn, Combobox, Command, Popover } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { ChannelIcon } from '~/modules/chat/ChannelIcon';
import { mayAddPeople, useChannels, useChatAction } from '~/modules/chat/useChat';

const ChannelChip = ({
  channel,
  onRemove,
}: {
  channel: ChatChannel;
  onRemove: (() => void) | null;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <li className="flex h-7 max-w-full items-center rounded-full border bg-background text-xs font-medium">
      <Link
        to={paths.channel(channel.id)}
        className="flex h-full min-w-0 items-center gap-1 rounded-full px-2.5 outline-none hover:bg-accent focus-visible:shadow-focus"
      >
        <ChannelIcon channel={channel} className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{channel.name}</span>
      </Link>
      {onRemove && (
        <button
          type="button"
          aria-label={t('remove-channel', 'Remove from #{{name}}', { name: channel.name })}
          className="mr-1 rounded-full p-0.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:shadow-focus"
          onClick={onRemove}
        >
          <IconX aria-hidden className="size-3" />
        </button>
      )}
    </li>
  );
};

const AddToChannel = ({
  channels,
  labelled,
  disabled,
  onAdd,
}: {
  channels: ChatChannel[];
  labelled: boolean;
  disabled: boolean;
  onAdd: (channelId: string) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const [open, setOpen] = useState(false);
  const label = t('add-channel', 'Add to a channel');

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            variant="outline"
            size={labelled ? 'sm' : 'icon'}
            disabled={disabled}
            aria-label={label}
            title={labelled ? undefined : label}
          />
        }
      >
        <IconPlus />
        {labelled && label}
      </Popover.Trigger>
      <Combobox.Content>
        <Command>
          <Command.Input
            placeholder={t('find-channel', 'Find a channel')}
            variant="secondary"
            focusOnMount
          />
          <Command.List className="max-h-64 overflow-y-auto">
            <Command.Empty>{t('no-channel', 'No channel matches')}</Command.Empty>
            {channels.map((channel) => (
              <Command.Item
                key={channel.id}
                value={channel.id}
                keywords={[channel.name ?? '']}
                onSelect={() => {
                  setOpen(false);
                  onAdd(channel.id);
                }}
              >
                <ChannelIcon channel={channel} className="size-4 text-muted-foreground" />
                <span className="truncate">{channel.name}</span>
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </Combobox.Content>
    </Popover>
  );
};

export const AgentChannels = ({ userId, className }: { userId: string; className?: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const channels = useChannels();
  const { refresh, failed } = useChatAction();
  const options = { onSuccess: refresh, onError: failed };
  const add = useMutation(orpc.chat.addMembers.mutationOptions(options));
  const remove = useMutation(orpc.chat.removeMember.mutationOptions(options));

  const rooms = (channels.data?.data ?? [])
    .filter((channel) => channel.kind === 'channel' && !channel.archivedAt)
    .toSorted((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));

  const answersIn = (channel: ChatChannel) => channel.agents.some(({ id }) => id === userId);
  const joined = rooms.filter(answersIn);
  const others = rooms.filter((channel) => !answersIn(channel) && mayAddPeople(channel));

  if (!channels.isError && !joined.length && !others.length) return null;

  return (
    <section className={cn('flex flex-col gap-1.5', className)}>
      <h2 className="text-xs font-medium text-muted-foreground">{t('channels', 'Channels')}</h2>
      {channels.isError ? (
        <p role="alert" className="text-sm text-destructive-text">
          {messageOf(channels.error)}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {joined.length > 0 && (
            <ul aria-label={t('channels', 'Channels')} className="contents">
              {joined.map((channel) => (
                <ChannelChip
                  key={channel.id}
                  channel={channel}
                  onRemove={
                    channel.canManage ? () => remove.mutate({ id: channel.id, userId }) : null
                  }
                />
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <AddToChannel
              channels={others}
              labelled={joined.length === 0}
              disabled={add.isPending}
              onAdd={(id) => add.mutate({ id, userIds: [userId] })}
            />
          )}
        </div>
      )}
    </section>
  );
};

import type { ChatChannel } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconEye, IconEyeOff } from '@tabler/icons-react';
import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { Button, cn, Dialog, Spinner } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { liveOptions } from '~/lib/live';
import { useChatNav } from './chatState';
import { channelTitle, useChatAction } from './useChat';

const HiddenRow = ({ channel, onOpen }: { channel: ChatChannel; onOpen: () => void }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();

  const show = useMutation(
    orpc.chat.updateMembership.mutationOptions({ onSuccess: refresh, onError: failed }),
  );

  return (
    <li className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-accent">
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 truncate py-1.5 text-left text-sm font-medium text-foreground"
      >
        {channel.kind === 'channel' && '#'}
        {channelTitle(channel) || t('just-you', 'Just you')}
      </button>
      <Button
        variant="outline"
        size="sm"
        disabled={show.isPending}
        onClick={() => show.mutate({ id: channel.id, hidden: false })}
      >
        <IconEye />
        {t('unhide', 'Show')}
      </Button>
    </li>
  );
};

/** At the end of the list: the conversations the member hid, and bringing them back. */
export const HiddenChats = () => {
  const { t } = useTranslation('chat');
  const { openChannel } = useChatNav();
  const [open, setOpen] = useState(false);

  const hidden = useQuery(
    orpc.chat.channels.queryOptions({
      input: open ? { hidden: true } : skipToken,
      ...liveOptions(['chat']),
    }),
  );

  const channels = hidden.data?.data ?? [];

  return (
    <div className="px-2">
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-start"
        onClick={() => setOpen(true)}
      >
        <IconEyeOff />
        <span className="text-muted-foreground">{t('hidden-chats', 'Hidden chats')}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <Dialog.Content className="sm:max-w-md">
          <Dialog.Header>
            <Dialog.Title>{t('hidden-chats', 'Hidden chats')}</Dialog.Title>
            <Dialog.Description>
              {t(
                'hidden-chats-hint',
                'A hidden chat comes back by itself when someone writes in it.',
              )}
            </Dialog.Description>
          </Dialog.Header>
          {hidden.isPending && <Spinner className="mx-auto" />}
          {hidden.isError && (
            <p role="alert" className="text-sm text-destructive-text">
              {messageOf(hidden.error)}
            </p>
          )}
          {hidden.isSuccess && !channels.length && (
            <p className="text-sm text-muted-foreground">
              {t('hidden-chats-none', 'You have not hidden any chat.')}
            </p>
          )}
          <ul
            className={cn('flex max-h-80 flex-col overflow-y-auto', !channels.length && 'hidden')}
          >
            {channels.map((channel) => (
              <HiddenRow
                key={channel.id}
                channel={channel}
                onOpen={() => {
                  setOpen(false);
                  openChannel(channel.id);
                }}
              />
            ))}
          </ul>
        </Dialog.Content>
      </Dialog>
    </div>
  );
};

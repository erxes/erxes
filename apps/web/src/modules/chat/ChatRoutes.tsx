import type { ChatChannel } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { IconPencilPlus, IconSearch } from '@tabler/icons-react';
import { AppLayout, Button, Command, IconTip, Spinner } from 'erxes-ui';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { lazyNamed } from '~/lib/lazyNamed';
import { ChannelPage } from './ChannelPage';
import { ChatSidebar } from './ChatSidebar';
import { channelTitle, useChannels } from './useChat';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CreateChannelDialog = lazyNamed<'CreateChannelDialog', DialogProps>(
  () => import('./CreateChannelDialog'),
  'CreateChannelDialog',
);

const NewMessageDialog = lazyNamed<'NewMessageDialog', DialogProps>(
  () => import('./NewMessageDialog'),
  'NewMessageDialog',
);

const BrowseChannelsDialog = lazyNamed<
  'BrowseChannelsDialog',
  DialogProps & { onCreate: () => void }
>(() => import('./BrowseChannelsDialog'), 'BrowseChannelsDialog');

type Dialogs = 'channel' | 'message' | 'browse' | 'jump' | null;

/**
 * Where `/chat` opens: the conversation that mentions the member, else the default channel.
 * Undefined while the list loads, null when there is none.
 */
const landingOf = (channels: ChatChannel[] | undefined) => {
  if (!channels) return undefined;

  const first =
    channels.find((channel) => channel.mentionCount > 0) ??
    channels.find((channel) => channel.isDefault) ??
    channels[0];

  return first?.id ?? null;
};

/** Jump to any of the member's conversations by name. */
const JumpTo = ({
  open,
  onOpenChange,
  channels,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channels: ChatChannel[];
}) => {
  const { t } = useTranslation('chat');
  const navigate = useNavigate();

  return (
    <Command.Dialog open={open} onOpenChange={onOpenChange} title={t('jump', 'Jump to…')}>
      <Command.Input placeholder={t('jump-placeholder', 'Jump to a conversation…')} />
      <Command.List>
        <Command.Empty>{t('jump-none', 'No conversation matches')}</Command.Empty>
        {channels.map((channel) => (
          <Command.Item
            key={channel.id}
            value={`${channelTitle(channel)} ${channel.id}`}
            onSelect={() => {
              onOpenChange(false);
              void navigate(paths.chat.channel(channel.id));
            }}
          >
            <span className="text-muted-foreground">{channel.kind === 'channel' ? '#' : '@'}</span>
            {channelTitle(channel)}
          </Command.Item>
        ))}
      </Command.List>
    </Command.Dialog>
  );
};

const SidebarTop = ({ onNew, onJump }: { onNew: () => void; onJump: () => void }) => {
  const { t } = useTranslation('chat');

  return (
    <div className="flex items-center gap-1.5 px-2 pt-2">
      <Button variant="outline" className="flex-1 justify-start" onClick={onJump}>
        <IconSearch />
        <span className="text-muted-foreground">{t('jump', 'Jump to…')}</span>
      </Button>
      <IconTip label={t('new-message', 'New message')}>
        <Button
          variant="outline"
          size="icon"
          aria-label={t('new-message', 'New message')}
          onClick={onNew}
        >
          <IconPencilPlus />
        </Button>
      </IconTip>
    </div>
  );
};

/** The Chat app at `chat/*`: its sidebar of conversations and the open one. */
export const ChatRoutes = () => {
  const { t } = useTranslation('chat');
  const channels = useChannels();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const list = channels.data?.data ?? [];
  const show = (which: Dialogs) => (open: boolean) => setDialog(open ? which : null);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <AppLayout
        id="chat"
        title={t('chat', 'Chat')}
        sidebar={
          <>
            <SidebarTop onNew={() => setDialog('message')} onJump={() => setDialog('jump')} />
            {channels.isPending && <Spinner className="m-4" />}
            {channels.isError && (
              <p role="alert" className="p-3 text-xs text-destructive-text">
                {messageOf(channels.error)}
              </p>
            )}
            <ChatSidebar
              channels={list}
              onCreateChannel={() => setDialog('channel')}
              onNewMessage={() => setDialog('message')}
              onBrowse={() => setDialog('browse')}
            />
          </>
        }
      >
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Routes>
            <Route
              path=":channelId?"
              element={<ChannelPage landingId={landingOf(channels.data?.data)} />}
            />
          </Routes>
        </div>
      </AppLayout>
      {/* Each dialog's code loads the first time it opens. */}
      <Suspense fallback={null}>
        {dialog === 'channel' && <CreateChannelDialog open onOpenChange={show('channel')} />}
        {dialog === 'message' && <NewMessageDialog open onOpenChange={show('message')} />}
        {dialog === 'browse' && (
          <BrowseChannelsDialog
            open
            onOpenChange={show('browse')}
            onCreate={() => setDialog('channel')}
          />
        )}
      </Suspense>
      <JumpTo open={dialog === 'jump'} onOpenChange={show('jump')} channels={list} />
    </div>
  );
};

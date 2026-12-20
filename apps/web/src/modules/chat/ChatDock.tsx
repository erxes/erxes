import type { ChatChannel } from '@erxes/core-contract';
import { messageOf } from '@erxes/core-contract/client';
import { IconMessages, IconPencilPlus, IconSearch, IconX } from '@tabler/icons-react';
import { Button, cn, Command, Empty, Spinner } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import { RecordSidePanel } from '~/modules/side-panel/RecordSidePanel';
import { HeaderAction } from './ChannelHeader';
import { ChannelView } from './ChannelView';
import {
  CHAT_WIDTH,
  chatFullscreenState,
  chatOpenState,
  chatWidthState,
  useChatNav,
} from './chatState';
import { ConversationList } from './ConversationList';
import { BrowserNotifyAsk } from './BrowserNotifyAsk';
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
  const { openChannel } = useChatNav();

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
              openChannel(channel.id);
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

/** The panel's list side: its title, search, and every conversation of the member's. */
const ListPane = ({
  hidden,
  channels,
  onDialog,
  onClose,
}: {
  hidden: boolean;
  channels: ReturnType<typeof useChannels>;
  onDialog: (dialog: Dialogs) => void;
  onClose: () => void;
}) => {
  const { t } = useTranslation('chat');

  return (
    <div
      className={cn(
        'min-h-0 w-full shrink-0 flex-col bg-sidebar @2xl/record-panel:w-64 @2xl/record-panel:border-r',
        hidden ? 'hidden @2xl/record-panel:flex' : 'flex',
      )}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        <h2 className="flex-1 px-2 text-sm font-semibold text-foreground">{t('chat', 'Chat')}</h2>
        <HeaderAction label={t('new-message', 'New message')} onClick={() => onDialog('message')}>
          <IconPencilPlus />
        </HeaderAction>
        <HeaderAction label={t('close', 'Close')} onClick={onClose}>
          <IconX />
        </HeaderAction>
      </div>
      <BrowserNotifyAsk />
      <div className="px-2 pt-2">
        <Button variant="outline" className="w-full justify-start" onClick={() => onDialog('jump')}>
          <IconSearch />
          <span className="text-muted-foreground">{t('jump', 'Jump to…')}</span>
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {channels.isPending && <Spinner className="m-4" />}
        {channels.isError && (
          <p role="alert" className="p-3 text-xs text-destructive-text">
            {messageOf(channels.error)}
          </p>
        )}
        <ConversationList
          channels={channels.data?.data ?? []}
          onCreateChannel={() => onDialog('channel')}
          onNewMessage={() => onDialog('message')}
          onBrowse={() => onDialog('browse')}
        />
      </div>
    </div>
  );
};

/** Beside the list in a wide panel, before a conversation is picked. */
const NoneOpen = ({ onNew }: { onNew: () => void }) => {
  const { t } = useTranslation('chat');

  return (
    <Empty className="hidden flex-1 @2xl/record-panel:flex">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconMessages />
        </Empty.Media>
        <Empty.Title>{t('pick-conversation', 'Pick a conversation')}</Empty.Title>
        <Empty.Description>
          {t('pick-conversation-hint', 'Or start one with a teammate or an AI employee.')}
        </Empty.Description>
      </Empty.Header>
      <Empty.Content>
        <Button variant="outline" onClick={onNew}>
          <IconPencilPlus />
          {t('new-message', 'New message')}
        </Button>
      </Empty.Content>
    </Empty>
  );
};

const focusToggle = () => {
  const toggle = document.querySelector('[aria-controls="chat-dock"]');

  if (toggle instanceof HTMLElement) toggle.focus();
};

/**
 * Chat beside every page: the conversations, and the open one with its thread or details. Narrow,
 * it shows one of them at a time; wide, the list stays beside the conversation.
 */
export const ChatDock = ({ open }: { open: boolean }) => {
  const { t } = useTranslation('chat');
  const [width, setWidth] = useAtom(chatWidthState);
  const setOpen = useSetAtom(chatOpenState);
  const { channelId } = useChatNav();
  const channels = useChannels();
  const [fullscreen, setFullscreen] = useAtom(chatFullscreenState);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const show = (which: Dialogs) => (shown: boolean) => setDialog(shown ? which : null);

  const close = () => {
    setOpen(false);
    setFullscreen(false);
    focusToggle();
  };

  return (
    <RecordSidePanel
      id="chat-dock"
      label={t('chat', 'Chat')}
      hidden={!open}
      // Full screen, the panel covers the window, top bar too, until it's turned back.
      className={
        fullscreen
          ? 'z-50'
          : 'absolute top-12 right-2 bottom-2 z-30 rounded-xl border shadow-xl max-md:fixed max-md:inset-0 max-md:z-50 max-md:w-full max-md:rounded-none max-md:border-0'
      }
      width={width}
      maxWidth={CHAT_WIDTH.max}
      onWidthChange={setWidth}
      expanded={fullscreen}
      onExpandedChange={setFullscreen}
      expandable={false}
    >
      {/* Clips to the panel's corners; the resize handle, outside it, stays whole. */}
      <div
        className={cn(
          'flex min-h-0 flex-1 overflow-hidden',
          !fullscreen && 'rounded-xl max-md:rounded-none',
        )}
      >
        <ListPane
          hidden={Boolean(channelId)}
          channels={channels}
          onDialog={setDialog}
          onClose={close}
        />
        {channelId ? (
          <ChannelView channelId={channelId} onClose={close} />
        ) : (
          <NoneOpen onNew={() => setDialog('message')} />
        )}
      </div>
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
      <JumpTo
        open={dialog === 'jump'}
        onOpenChange={show('jump')}
        channels={channels.data?.data ?? []}
      />
    </RecordSidePanel>
  );
};

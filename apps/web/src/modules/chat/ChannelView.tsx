import type { ChatChannel } from '@erxes/core-contract';
import { isApiError, messageOf, orpc } from '@erxes/core-contract/client';
import { IconArchive, IconSpeakerphone } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, cn, Empty, Skeleton, Spinner } from 'erxes-ui';
import { type ReactNode, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { i18n } from '~/i18n';
import { lazyNamed } from '~/lib/lazyNamed';
import { ArtifactCanvasContext } from '~/modules/assistant/artifacts/canvasContext';
import { ChannelHeader, ChannelTools } from './ChannelHeader';
import { ChatDropZone } from './ChatDropZone';
import { type DetailsTab, useChatNav } from './chatState';
import { Composer } from './Composer';
import { MessageList } from './MessageList';
import { channelTitle, useChannel, useChatAction } from './useChat';

const ThreadPanel = lazyNamed(() => import('./ThreadPanel'), 'ThreadPanel');

// Details (settings, people, bridges) load when first opened.
const DetailsPanel = lazyNamed<
  'DetailsPanel',
  {
    channel: ChatChannel;
    tab: DetailsTab;
    onTab: (tab: DetailsTab) => void;
    onClose: () => void;
    onOpenThread: (id: string) => void;
  }
>(() => import('./DetailsPanel'), 'DetailsPanel');

// A file opens with the assistant's code and words, fetched with the first one.
const ArtifactPanel = lazyNamed(async () => {
  const [panel] = await Promise.all([import('./ArtifactPanel'), i18n.loadNamespaces('assistant')]);

  return panel;
}, 'ArtifactPanel');

// What an AI employee does shows as the assistant's work does, with its code and words.
const EmployeeMessages = lazyNamed(async () => {
  const [list] = await Promise.all([
    import('./EmployeeMessages'),
    i18n.loadNamespaces('assistant'),
  ]);

  return list;
}, 'EmployeeMessages');

const PanelLoading = () => (
  <div className="flex w-full items-start justify-center bg-background p-8 @5xl/record-panel:w-96 @5xl/record-panel:shrink-0 @5xl/record-panel:border-l">
    <Spinner />
  </div>
);

/** The AI employee the member talks to alone, in their direct chat. */
const employeeIn = (channel: ChatChannel | undefined) =>
  channel?.kind === 'direct' ? channel.people.find(({ kind }) => kind === 'agent')?.id : undefined;

/** The open file, or else the thread or details, beside the conversation. */
const SidePanel = ({ channel }: { channel: ChatChannel }) => {
  const nav = useChatNav();

  if (nav.artifact)
    return (
      <div className="flex min-h-0 w-full flex-col bg-background @5xl/record-panel:w-1/2 @5xl/record-panel:shrink-0 @5xl/record-panel:border-l">
        <Suspense fallback={<Spinner className="mx-auto my-8" />}>
          <ArtifactPanel
            channelId={channel.id}
            fileKey={nav.artifact}
            onShow={nav.openArtifact}
            onClose={() => nav.openArtifact(null)}
          />
        </Suspense>
      </div>
    );

  if (nav.thread)
    return (
      <Suspense fallback={<PanelLoading />}>
        <ThreadPanel
          key={nav.thread}
          channel={channel}
          threadId={nav.thread}
          onClose={() => nav.openThread(null)}
        />
      </Suspense>
    );

  return (
    nav.details && (
      <Suspense fallback={<PanelLoading />}>
        <DetailsPanel
          key={channel.id}
          channel={channel}
          tab={nav.details}
          onTab={nav.showDetails}
          onClose={() => nav.showDetails(null)}
          onOpenThread={nav.openThread}
        />
      </Suspense>
    )
  );
};

/** What sits under the messages: the composer, or why the member can't write here. */
const Footer = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();
  const join = useMutation(orpc.chat.join.mutationOptions({ onSuccess: refresh, onError: failed }));
  const title = channel.kind === 'channel' ? `#${channel.name ?? ''}` : channelTitle(channel);

  if (channel.archivedAt)
    return (
      <div className="mx-4 mb-4 flex items-center gap-2 rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
        <IconArchive className="size-4 shrink-0" />
        {t('archived-note', 'This channel is archived: you can read it, but nobody writes here.')}
      </div>
    );

  if (!channel.membership)
    return (
      <div className="mx-4 mb-4 flex flex-col items-center gap-2 rounded-xl border bg-muted/50 px-4 py-4 text-center">
        <p className="text-sm text-foreground">
          {t('previewing', 'You are looking at {{name}}', { name: title })}
        </p>
        <Button disabled={join.isPending} onClick={() => join.mutate({ id: channel.id })}>
          {t('join-channel', 'Join channel')}
        </Button>
      </div>
    );

  if (!channel.canPost)
    return (
      <div className="mx-4 mb-4 flex items-center gap-2 rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
        <IconSpeakerphone className="size-4 shrink-0" />
        {t('announcement-note', 'Only admins post here. Reply in a thread to join in.')}
      </div>
    );

  return (
    <Composer
      key={channel.id}
      channelId={channel.id}
      placeholder={t('message-placeholder', 'Message {{name}}', { name: title })}
      focusOnOpen
    />
  );
};

/** The messages, with what an AI employee does for them when the member talks to one. */
const Messages = ({ channel }: { channel: ChatChannel }) => {
  const nav = useChatNav();
  const employeeId = employeeIn(channel);

  const list = {
    channel,
    highlightId: nav.thread,
    onOpenThread: nav.openThread,
  };

  return employeeId ? (
    <Suspense fallback={<Loading />}>
      <EmployeeMessages employeeId={employeeId} {...list} />
    </Suspense>
  ) : (
    <MessageList {...list} />
  );
};

const Loading = () => (
  <div className="flex flex-1 flex-col gap-4 p-5">
    {[0, 1, 2, 3].map((row) => (
      <div key={row} className="flex gap-3">
        <Skeleton className="size-9" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    ))}
  </div>
);

/** The open conversation was deleted, or the member can no longer see it. */
const Missing = ({ error, onBack }: { error: unknown; onBack: () => void }) => {
  const { t } = useTranslation('chat');

  return (
    <Empty className="flex-1">
      <Empty.Header>
        <Empty.Title>
          {isApiError(error, 'NOT_FOUND')
            ? t('not-found', 'This conversation is gone, or it is private')
            : messageOf(error)}
        </Empty.Title>
      </Empty.Header>
      <Empty.Content>
        <Button variant="outline" onClick={onBack}>
          {t('back-to-chat', 'Back to chat')}
        </Button>
      </Empty.Content>
    </Empty>
  );
};

/**
 * One conversation in the chat panel, or on a page of its own, with its thread, details or an open
 * file beside it when there is room, or over it when there is not.
 */
export const ChannelView = ({
  channelId,
  onClose,
  renderHeader,
}: {
  channelId: string;
  /** Closes the panel; null on a page. */
  onClose: (() => void) | null;
  renderHeader?: ((tools: ReactNode) => ReactNode) | undefined;
}) => {
  const nav = useChatNav();
  const channel = useChannel(channelId);
  const data = channel.data;
  const side = Boolean(data && (nav.artifact ?? nav.thread ?? nav.details));
  const onDetails = (tab: DetailsTab) => nav.showDetails(nav.details === tab ? null : tab);

  return (
    <ArtifactCanvasContext value={{ shown: nav.artifact, show: nav.openArtifact }}>
      {renderHeader?.(data && <ChannelTools channel={data} onDetails={onDetails} />)}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <section
          data-employee={employeeIn(data) && ''}
          className={cn(
            'min-h-0 min-w-0 flex-1 flex-col bg-background',
            side ? 'hidden @5xl/record-panel:flex' : 'flex',
          )}
        >
          {!renderHeader && (
            <ChannelHeader
              channel={data}
              onBack={nav.home}
              onClose={onClose}
              onDetails={onDetails}
            />
          )}
          {data && (
            <ChatDropZone>
              <Messages key={data.id} channel={data} />
              <div className="in-data-employee:mx-auto in-data-employee:w-full in-data-employee:max-w-3xl">
                <Footer channel={data} />
              </div>
            </ChatDropZone>
          )}
          {channel.isError && <Missing error={channel.error} onBack={nav.home} />}
          {channel.isPending && <Loading />}
        </section>
        {data && <SidePanel channel={data} />}
      </div>
    </ArtifactCanvasContext>
  );
};

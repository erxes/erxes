import type { ChatChannel } from '@erxes/core-contract';
import { isApiError, messageOf, orpc } from '@erxes/core-contract/client';
import { IconArchive, IconSpeakerphone } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, cn, Empty, Skeleton, Spinner } from 'erxes-ui';
import { Suspense } from 'react';
import { parseAsStringLiteral, useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useParams } from 'react-router-dom';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { ChannelHeader, DETAILS_TABS, type DetailsTab } from './ChannelHeader';
import { Composer } from './Composer';
import { MessageList } from './MessageList';
import { ThreadPanel } from './ThreadPanel';
import { channelTitle, useChannel, useChatAction } from './useChat';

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

const PanelLoading = () => (
  <div className="flex w-full items-start justify-center border-l bg-background p-8 md:w-96 md:shrink-0">
    <Spinner />
  </div>
);

/** What sits under the messages: the composer, or why the member can't write here. */
const Footer = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const { refresh, failed } = useChatAction();
  const join = useMutation(orpc.chat.join.mutationOptions({ onSuccess: refresh, onError: failed }));
  const title = channel.kind === 'channel' ? `#${channel.name ?? ''}` : channelTitle(channel);

  if (channel.archivedAt)
    return (
      <div className="mx-5 mb-4 flex items-center gap-2 rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
        <IconArchive className="size-4 shrink-0" />
        {t('archived-note', 'This channel is archived: you can read it, but nobody writes here.')}
      </div>
    );

  if (!channel.membership)
    return (
      <div className="mx-5 mb-4 flex flex-col items-center gap-2 rounded-xl border bg-muted/50 px-4 py-4 text-center">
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
      <div className="mx-5 mb-4 flex items-center gap-2 rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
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

const Loading = () => (
  <div className="flex flex-1 flex-col gap-4 p-5">
    <Skeleton className="h-6 w-48" />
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

const Missing = ({ error }: { error: unknown }) => {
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
        <Button variant="outline" render={<Link to={paths.chat.home} />}>
          {t('back-to-chat', 'Back to chat')}
        </Button>
      </Empty.Content>
    </Empty>
  );
};

/** In place of the messages while no conversation is open: loading, gone, or none yet. */
const NotOpen = ({
  query,
  waiting,
}: {
  query: { isError: boolean; error: unknown };
  waiting: boolean;
}) => {
  const { t } = useTranslation('chat');

  if (query.isError) return <Missing error={query.error} />;

  if (waiting) return <Loading />;

  return (
    <p className="m-auto text-sm text-muted-foreground">
      {t('no-conversations', 'No conversations yet')}
    </p>
  );
};

/**
 * `/chat` and `/chat/:channelId`: one page, so its title bar stays put while conversations load
 * and change. `/chat` opens `landingId`.
 */
export const ChannelPage = ({ landingId }: { landingId: string | null | undefined }) => {
  const { channelId } = useParams();
  const channel = useChannel(channelId);
  const [thread, setThread] = useQueryState('thread');
  // Not `panel`: that one opens core's side panel.
  const [panel, setPanel] = useQueryState('details', parseAsStringLiteral(DETAILS_TABS));
  const data = channel.data;
  const side = Boolean(data && (thread ?? panel));

  const openThread = (id: string) => {
    void setPanel(null);
    void setThread(id);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      {!channelId && landingId && <Navigate to={paths.chat.channel(landingId)} replace />}
      <section
        className={cn(
          'min-h-0 min-w-0 flex-1 flex-col bg-background',
          side ? 'hidden md:flex' : 'flex',
        )}
      >
        <ChannelHeader
          channel={data}
          onDetails={(tab) => {
            void setThread(null);
            void setPanel(panel === tab ? null : tab);
          }}
        />
        {data ? (
          <>
            <MessageList
              key={data.id}
              channel={data}
              highlightId={thread}
              onOpenThread={openThread}
            />
            <Footer channel={data} />
          </>
        ) : (
          <NotOpen query={channel} waiting={Boolean(channelId) || landingId !== null} />
        )}
      </section>
      {data && thread && (
        <ThreadPanel
          key={thread}
          channel={data}
          threadId={thread}
          onClose={() => void setThread(null)}
        />
      )}
      {data && !thread && panel && (
        <Suspense fallback={<PanelLoading />}>
          <DetailsPanel
            key={data.id}
            channel={data}
            tab={panel}
            onTab={(tab) => void setPanel(tab)}
            onClose={() => void setPanel(null)}
            onOpenThread={openThread}
          />
        </Suspense>
      )}
    </div>
  );
};

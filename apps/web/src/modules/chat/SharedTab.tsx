import type { ChatChannel, ChatSharedItem } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconFile, IconLink, IconPhoto, IconPlayerPlay } from '@tabler/icons-react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button, ToggleGroup, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';
import { fileDownloadUrl } from '~/lib/files';
import { liveOptions } from '~/lib/live';
import { PanelEmpty } from './PanelEmpty';
import { VoicePlayer } from './VoicePlayer';

const KINDS = ['media', 'files', 'voice', 'links'] as const;

type Kind = (typeof KINDS)[number];

const isKind = (value: unknown): value is Kind => KINDS.some((kind) => kind === value);

const Media = ({ items }: { items: ChatSharedItem[] }) => (
  <ul className="grid grid-cols-3 gap-1">
    {items.map((item) => {
      const url = fileDownloadUrl(item.fileId ?? '');
      const video = item.contentType?.startsWith('video/');

      return (
        <li key={item.id}>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            aria-label={item.name}
            className="relative flex aspect-square items-center justify-center overflow-hidden rounded-md bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {video ? (
              <IconPlayerPlay className="size-6 text-muted-foreground" />
            ) : (
              <img src={url} alt={item.name} loading="lazy" className="size-full object-cover" />
            )}
          </a>
        </li>
      );
    })}
  </ul>
);

/** A file or a link on a line of its own, with who shared it when. */
const Line = ({ item }: { item: ChatSharedItem }) => {
  const format = useFormat();

  return (
    <li>
      <a
        href={item.fileId ? fileDownloadUrl(item.fileId) : item.name}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-accent"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          {item.fileId ? <IconFile className="size-4" /> : <IconLink className="size-4" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium text-foreground">{item.name}</span>
          <span className="text-xs text-muted-foreground">{format.date(item.createdAt)}</span>
        </span>
      </a>
    </li>
  );
};

const Items = ({ kind, items }: { kind: Kind; items: ChatSharedItem[] }) => {
  if (kind === 'media') return <Media items={items} />;

  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) =>
        kind === 'voice' ? (
          <li key={item.id}>
            <VoicePlayer src={fileDownloadUrl(item.fileId ?? '')} voice={item.voice} />
          </li>
        ) : (
          <Line key={item.id} item={item} />
        ),
      )}
    </ul>
  );
};

/** Everything shared in the conversation: photos and videos, files, voice messages and links. */
export const SharedTab = ({ channel }: { channel: ChatChannel }) => {
  const { t } = useTranslation('chat');
  const [kind, setKind] = useState<Kind>('media');
  const topics = liveOptions([`chat:${channel.id}`]);

  const counts = useQuery(
    orpc.chatMessages.sharedCounts.queryOptions({ input: { channelId: channel.id }, ...topics }),
  );

  const shared = useInfiniteQuery(
    orpc.chatMessages.shared.infiniteOptions({
      input: (page) => ({ ...page, channelId: channel.id, kind }),
      ...forwardPaging(30),
      ...topics,
    }),
  );

  const labels = {
    media: t('shared-media', 'Media'),
    files: t('shared-files', 'Files'),
    voice: t('shared-voice', 'Voice'),
    links: t('shared-links', 'Links'),
  };

  return (
    <div className="flex flex-col gap-3 p-4">
      <ToggleGroup
        value={[kind]}
        onValueChange={([next]) => {
          if (isKind(next)) setKind(next);
        }}
        className="grid w-full grid-cols-4"
      >
        {KINDS.map((item) => (
          <ToggleGroup.Item key={item} value={item}>
            {labels[item]}
            <span className="text-muted-foreground tabular-nums">{counts.data?.[item] ?? ''}</span>
          </ToggleGroup.Item>
        ))}
      </ToggleGroup>
      <QueryState
        query={shared}
        isEmpty={(result) => !result.pages[0]?.data.length}
        empty={
          <PanelEmpty
            icon={<IconPhoto />}
            title={t('shared-none', 'Nothing here yet')}
            hint={t('shared-none-hint', 'What people send in this chat is kept here.')}
          />
        }
      >
        {(result) => <Items kind={kind} items={result.pages.flatMap((page) => page.data)} />}
      </QueryState>
      {shared.hasNextPage && (
        <Button
          variant="ghost"
          disabled={shared.isFetchingNextPage}
          onClick={() => void shared.fetchNextPage()}
        >
          {t('show-more', 'Show more')}
        </Button>
      )}
    </div>
  );
};

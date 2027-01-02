import type { ChatChannel, ChatMessage, User } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconFile, IconPaperclip } from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { memberName, Skeleton } from 'erxes-ui';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { i18n } from '~/i18n';
import { fileDownloadUrl } from '~/lib/files';
import { lazyNamed } from '~/lib/lazyNamed';
import { hasUi, withoutUi } from '~/modules/assistant/ui/blocks';
import { filesOf } from './messageArtifacts';

// The Markdown renderer loads after the conversation shows; until then the text shows plain.
const Markdown = lazyNamed<'Markdown', { text: string; streaming: boolean }>(
  () => import('~/modules/assistant/Markdown'),
  'Markdown',
);

// A file's row has the assistant's look and words, fetched with the first message that has one.
const ArtifactRow = lazyNamed(async () => {
  const [card] = await Promise.all([
    import('~/modules/assistant/artifacts/ArtifactCard'),
    i18n.loadNamespaces('assistant'),
  ]);

  return card;
}, 'ArtifactRow');

// The A2UI renderer loads on demand with the assistant vocabulary when a message carries `<a2ui>`.
const MessageUi = lazyNamed<
  'MessageUi',
  { message: ChatMessage; channelKind?: ChatChannel['kind']; live: boolean; inThread?: boolean }
>(async () => {
  const [reply] = await Promise.all([import('./MessageUi'), i18n.loadNamespaces('assistant')]);

  return reply;
}, 'MessageUi');

const MessageSections = lazyNamed(() => import('./MessageSections'), 'MessageSections');

const VoicePlayer = lazyNamed(() => import('./VoicePlayer'), 'VoicePlayer');

/** The reports, tables and documents an AI employee made with its answer: each opens beside it. */
const MessageArtifacts = ({ message }: { message: ChatMessage }) =>
  message.artifacts.length > 0 && (
    <Suspense fallback={<Skeleton className="h-14 w-full max-w-md" />}>
      <div className="flex flex-col gap-2">
        {filesOf(message).map(({ key, artifact }) => (
          <ArtifactRow key={key} artifact={artifact} rowKey={key} />
        ))}
      </div>
    </Suspense>
  );

const escapeForPattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The mentioned people's `@Name` in bold, so they stand out in the Markdown. */
const withMentions = (body: string, mentioned: User[]) =>
  mentioned.reduce((text, person) => {
    const name = memberName(person);

    return name
      ? text.replace(new RegExp(`(^|\\s)@${escapeForPattern(name)}`, 'g'), `$1**@${name}**`)
      : text;
  }, body);

const isImage = (contentType: string | null | undefined) => contentType?.startsWith('image/');

const useMessageFiles = (fileIds: string[]) =>
  useQuery(
    orpc.files.list.queryOptions({
      input: fileIds.length ? { ids: fileIds.toSorted().join(',') } : skipToken,
      select: (page) => page.data,
    }),
  );

/** The message's words, left out when they only name the files shown under them. */
const MessageWords = ({
  message,
  members,
  channelKind,
  live,
  inThread,
}: {
  message: ChatMessage;
  members: Map<string, User>;
  channelKind?: ChatChannel['kind'];
  live: boolean;
  inThread: boolean;
}) => {
  const files = useMessageFiles(message.fileIds).data ?? [];

  const names = message.fileIds.map((id) => files.find((file) => file.id === id)?.name).join(', ');

  if (message.body === names) return null;

  if (hasUi(message.body)) {
    return (
      <Suspense
        fallback={
          <p className="text-sm whitespace-pre-wrap text-foreground/90">
            {withoutUi(message.body)}
          </p>
        }
      >
        <MessageUi message={message} channelKind={channelKind} live={live} inThread={inThread} />
      </Suspense>
    );
  }

  const mentioned = message.mentions.flatMap((id) => {
    const person = members.get(id);

    return person ? [person] : [];
  });

  return (
    <Suspense
      fallback={<p className="text-sm whitespace-pre-wrap text-foreground/90">{message.body}</p>}
    >
      <Markdown text={withMentions(message.body, mentioned)} streaming={false} />
    </Suspense>
  );
};

/** A message's files: pictures as thumbnails, the rest as chips to download. */
const MessageFiles = ({ fileIds }: { fileIds: string[] }) => {
  const files = useMessageFiles(fileIds);

  if (!fileIds.length) return null;

  if (files.isError)
    return (
      <p role="alert" className="text-xs text-destructive-text">
        {messageOf(files.error)}
      </p>
    );

  const images = (files.data ?? []).filter((file) => isImage(file.contentType));
  const others = (files.data ?? []).filter((file) => !isImage(file.contentType));

  return (
    <div className="flex flex-col gap-2">
      {files.isPending && <Skeleton className="h-24 w-40" />}
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((file) => (
            <a
              key={file.id}
              href={file.url}
              target="_blank"
              rel="noreferrer"
              className="block overflow-hidden rounded-lg border bg-muted"
            >
              <img src={file.url} alt={file.name} className="max-h-56 max-w-80 object-cover" />
            </a>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {others.map((file) => (
            <a
              key={file.id}
              href={`${file.url}?download=1`}
              className="flex h-9 max-w-72 items-center gap-2 rounded-md border bg-background px-2.5 text-sm hover:bg-accent"
            >
              <IconFile className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{file.name}</span>
              <IconPaperclip className="size-3 shrink-0 text-muted-foreground" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
};

/** What a message says: Markdown or A2UI surfaces, a deleted notice, and its files. */
export const MessageBody = ({
  message,
  members,
  channelKind,
  live = false,
  inThread = false,
}: {
  message: ChatMessage;
  members: Map<string, User>;
  channelKind?: ChatChannel['kind'];
  live?: boolean;
  inThread?: boolean;
}) => {
  const { t } = useTranslation('chat');

  if (message.deletedAt)
    return (
      <p className="text-sm text-muted-foreground italic">
        {t('deleted', 'This message was deleted.')}
      </p>
    );

  if (message.voice && message.fileIds[0])
    return (
      <Suspense fallback={<Skeleton className="h-13 w-64" />}>
        <VoicePlayer src={fileDownloadUrl(message.fileIds[0])} voice={message.voice} />
      </Suspense>
    );

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <MessageWords
        message={message}
        members={members}
        channelKind={channelKind}
        live={live}
        inThread={inThread}
      />
      <MessageArtifacts message={message} />
      {message.sections.length > 0 && (
        <Suspense fallback={<Skeleton className="h-28 w-64" />}>
          <MessageSections sections={message.sections} />
        </Suspense>
      )}
      <MessageFiles fileIds={message.fileIds} />
    </div>
  );
};

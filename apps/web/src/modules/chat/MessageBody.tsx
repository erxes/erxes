import type { AssistantAction, ChatChannel, ChatMessage, User } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconFile, IconPaperclip } from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { memberName, Skeleton } from 'erxes-ui';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { i18n } from '~/i18n';
import { fileDownloadUrl } from '~/lib/files';
import { lazyNamed } from '~/lib/lazyNamed';
import type { ReplyActions, ReplyState } from '~/modules/assistant/Reply';
import { hasUi, withoutUi } from '~/modules/assistant/ui/blocks';
import type { UiStage } from '~/modules/assistant/ui/host';
import { filesOf } from './messageArtifacts';
import { MessageSections } from './MessageSections';
import { useSendMessage } from './useChat';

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
const UiReply = lazyNamed<
  'UiReply',
  { text: string; state: ReplyState; actions: ReplyActions; stage: UiStage | null }
>(async () => {
  const [reply] = await Promise.all([
    import('~/modules/assistant/ui/UiReply'),
    i18n.loadNamespaces('assistant'),
  ]);

  return reply;
}, 'UiReply');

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

const formatActionValue = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(formatActionValue).filter(Boolean).join(', ');

  if (typeof value === 'string') return value.trim();

  if (typeof value === 'number' || typeof value === 'boolean') return String(value);

  return '';
};

const formatChatAction = (action: AssistantAction, label: string) => {
  const heading = label.trim() || action.name.replaceAll('_', ' ');

  const details = Object.entries(action.context ?? {})
    .map(([key, value]) => {
      const text = formatActionValue(value);

      return text ? `${key}: ${text}` : '';
    })
    .filter(Boolean)
    .join(', ');

  return details ? `${heading} (${details})` : heading;
};

/** Renders an A2UI chat reply and routes its interactive buttons and suggestions back into chat. */
const MessageUi = ({
  message,
  channelKind,
  live,
}: {
  message: ChatMessage;
  channelKind?: ChatChannel['kind'];
  live: boolean;
}) => {
  const send = useSendMessage();

  const post = (text: string) => {
    const clean = text.trim();

    if (!clean || send.isPending) return;

    const agentId =
      channelKind !== 'direct' && message.person?.kind === 'agent' ? message.userId : null;

    const mentionName = message.person?.name ?? message.person?.email ?? '';
    const body = agentId && mentionName ? `@${mentionName} ${clean}` : clean;

    send.mutate({
      channelId: message.channelId,
      threadId: message.threadId ?? undefined,
      body,
      mentions: agentId ? [agentId] : [],
    });
  };

  return (
    <Suspense
      fallback={
        <p className="text-sm whitespace-pre-wrap text-foreground/90">{withoutUi(message.body)}</p>
      }
    >
      <UiReply
        text={message.body}
        state={{ streaming: false, working: send.isPending, live, superseded: false }}
        actions={{
          onAsk: post,
          onAction: (action, label) => post(formatChatAction(action, label)),
        }}
        stage={null}
      />
    </Suspense>
  );
};

/** The message's words, left out when they only name the files shown under them. */
const MessageWords = ({
  message,
  members,
  channelKind,
  live,
}: {
  message: ChatMessage;
  members: Map<string, User>;
  channelKind?: ChatChannel['kind'];
  live: boolean;
}) => {
  const files = useMessageFiles(message.fileIds).data ?? [];

  const names = message.fileIds.map((id) => files.find((file) => file.id === id)?.name).join(', ');

  if (message.body === names) return null;

  if (hasUi(message.body)) {
    return <MessageUi message={message} channelKind={channelKind} live={live} />;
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
}: {
  message: ChatMessage;
  members: Map<string, User>;
  channelKind?: ChatChannel['kind'];
  live?: boolean;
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
      <MessageWords message={message} members={members} channelKind={channelKind} live={live} />
      <MessageArtifacts message={message} />
      <MessageSections sections={message.sections} />
      <MessageFiles fileIds={message.fileIds} />
    </div>
  );
};

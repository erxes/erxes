import type { ChatChannel, ChatMessage, User } from '@erxes/core-contract';
import { IconPinFilled } from '@tabler/icons-react';
import { Badge, cn, useFormat } from 'erxes-ui';
import { Suspense, use, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { lazyNamed } from '~/lib/lazyNamed';
import { MessageActions } from './MessageActions';
import { MessageBody } from './MessageBody';
import { PersonAvatar } from './PersonAvatar';
import { PROVIDERS } from './providers';
import { Quote } from './Quote';
import { Reactions } from './Reactions';
import { ReadMark } from './ReadMark';
import { ChatRunsContext } from './runsContext';
import { SystemLine } from './SystemLine';
import { useMessageActions } from './useChat';

/** Who wrote a message: a member or AI employee, or a person in a bridged app. */
const nameOfWriter = (message: ChatMessage) =>
  message.person?.name ?? message.person?.email ?? message.author?.name ?? 'erxes';

const EditBox = lazyNamed(() => import('./EditBox'), 'EditBox');

const RunParts = lazyNamed(() => import('./EmployeeRun'), 'RunParts');

const ThreadSummary = ({ message, onOpen }: { message: ChatMessage; onOpen: () => void }) => {
  const { t } = useTranslation('chat');
  const format = useFormat();

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group/thread mt-1 flex w-fit max-w-full items-center gap-2 rounded-md border border-transparent px-1.5 py-1 text-xs hover:border-border hover:bg-background"
    >
      <span className="flex -space-x-1">
        {message.repliers.slice(0, 3).map((person) => (
          <PersonAvatar key={person.id} person={person} face="xs" ring="sm" className="size-5" />
        ))}
      </span>
      <span className="font-semibold text-primary-text">
        {t('replies', '{{count}} replies', { count: message.replyCount })}
      </span>
      {message.lastReplyAt && (
        <span className="text-muted-foreground group-hover/thread:hidden">
          {t('last-reply', 'Last reply {{when}}', { when: format.relative(message.lastReplyAt) })}
        </span>
      )}
      <span className="hidden text-muted-foreground group-hover/thread:inline">
        {t('view-thread', 'View thread')}
      </span>
    </button>
  );
};

const Header = ({ message }: { message: ChatMessage }) => {
  const { t } = useTranslation('chat');
  const format = useFormat();

  return (
    <div className="flex items-baseline gap-2">
      <span className="truncate text-sm font-semibold text-foreground">
        {nameOfWriter(message)}
      </span>
      {message.person?.kind === 'agent' && (
        <Badge variant="secondary" size="sm">
          {t('ai-employee', 'AI employee')}
        </Badge>
      )}
      {message.source !== 'erxes' && (
        <Badge variant="secondary" size="sm">
          {t('via', 'via {{app}}', { app: PROVIDERS[message.source].name })}
        </Badge>
      )}
      <time
        dateTime={message.createdAt}
        title={format.dateTime(message.createdAt)}
        className="shrink-0 text-xs text-muted-foreground tabular-nums"
      >
        {format.time(message.createdAt)}
      </time>
    </div>
  );
};

const WriterPicture = ({ message }: { message: ChatMessage }) =>
  message.person ? (
    <PersonAvatar person={message.person} face="md" className="size-9" />
  ) : (
    <UserAvatar
      name={nameOfWriter(message)}
      src={message.author?.avatarUrl ?? null}
      className="size-9"
    />
  );

/** The writer's picture beside a message, or its time on hover when it follows on. */
const Gutter = ({ message, grouped }: { message: ChatMessage; grouped: boolean }) => {
  const format = useFormat();

  return (
    <div className="flex w-9 shrink-0 justify-center">
      {grouped ? (
        <time
          dateTime={message.createdAt}
          className="pt-1 text-2xs text-muted-foreground tabular-nums opacity-0 group-hover/message:opacity-100"
        >
          {format.time(message.createdAt)}
        </time>
      ) : (
        <WriterPicture message={message} />
      )}
    </div>
  );
};

/** What an AI employee planned, learned and changed for the message, in its direct chat. */
const Run = ({ messageId }: { messageId: string }) => {
  const chat = use(ChatRunsContext);
  const run = chat?.runs.get(messageId);

  return (
    chat &&
    run && (
      <Suspense fallback={null}>
        <RunParts run={run} agent={chat.agent} />
      </Suspense>
    )
  );
};

const EditableBody = ({
  message,
  members,
  channelKind,
  live,
  inThread,
  editing,
  onDone,
}: {
  message: ChatMessage;
  members: Map<string, User>;
  channelKind?: ChatChannel['kind'];
  live: boolean;
  inThread: boolean;
  editing: boolean;
  onDone: () => void;
}) => {
  const run = <Run messageId={message.id} />;

  const body = (
    <MessageBody
      message={message}
      members={members}
      channelKind={channelKind}
      live={live}
      inThread={inThread}
    />
  );

  return (
    <>
      {message.answerId && run}
      <Suspense fallback={body}>
        {editing ? <EditBox message={message} onDone={onDone} /> : body}
      </Suspense>
      {!message.answerId && run}
    </>
  );
};

/**
 * One message: the writer's picture and name (left out when it follows their previous one),
 * the text and files, reactions, its thread's summary and the hover toolbar.
 */
export const MessageItem = ({
  message,
  grouped,
  members,
  canManage,
  channelKind,
  live = false,
  inThread = false,
  highlighted = false,
  readBy = null,
  onOpenThread,
}: {
  message: ChatMessage;
  grouped: boolean;
  members: Map<string, User>;
  canManage: boolean;
  channelKind?: ChatChannel['kind'];
  live?: boolean;
  inThread?: boolean;
  highlighted?: boolean;
  /** Who has read it, for the member's own in a direct chat or a group. */
  readBy?: string[] | null;
  onOpenThread: (id: string) => void;
}) => {
  const { t } = useTranslation('chat');
  const { react } = useMessageActions();
  const [editing, setEditing] = useState(false);

  if (message.kind === 'system') return <SystemLine message={message} members={members} />;

  return (
    <div
      id={`message-${message.id}`}
      className={cn(
        'group/message relative flex gap-3 px-5 transition-colors hover:bg-muted/50',
        grouped ? 'py-0.5' : 'pt-2.5 pb-0.5',
        (highlighted || message.pinnedAt) && 'bg-primary/5',
      )}
    >
      <Gutter message={message} grouped={grouped} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {!grouped && <Header message={message} />}
        {message.pinnedAt && (
          <span className="flex items-center gap-1 text-xs font-medium text-primary-text">
            <IconPinFilled className="size-3" />
            {t('pinned', 'Pinned')}
          </span>
        )}
        {message.replyTo && <Quote quote={message.replyTo} channelId={message.channelId} />}
        <EditableBody
          message={message}
          members={members}
          channelKind={channelKind}
          live={live}
          inThread={inThread}
          editing={editing}
          onDone={() => setEditing(false)}
        />
        {message.editedAt && !message.deletedAt && !editing && (
          <span className="text-2xs text-muted-foreground">{t('edited', '(edited)')}</span>
        )}
        <Reactions
          message={message}
          members={members}
          onReact={(emoji) => react.mutate({ id: message.id, emoji })}
        />
        {!inThread && message.replyCount > 0 && (
          <ThreadSummary message={message} onOpen={() => onOpenThread(message.id)} />
        )}
      </div>
      {readBy && <ReadMark readBy={readBy} />}
      {!editing && !message.deletedAt && (
        <MessageActions
          message={message}
          canManage={canManage}
          inThread={inThread}
          onReply={() => onOpenThread(message.id)}
          onEdit={() => setEditing(true)}
        />
      )}
    </div>
  );
};

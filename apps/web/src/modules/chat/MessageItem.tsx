import type { ChatMessage, User } from '@erxes/core-contract';
import { IconPinFilled } from '@tabler/icons-react';
import { Badge, Button, cn, Textarea, useFormat } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { MessageActions } from './MessageActions';
import { MessageBody } from './MessageBody';
import { PersonAvatar } from './PersonAvatar';
import { PROVIDERS } from './providers';
import { Reactions } from './Reactions';
import { SystemLine } from './SystemLine';
import { type Typer, TypingNote } from './TypingLine';
import { useMessageActions } from './useChat';

/** Who wrote a message: a member or AI employee, or a person in a bridged app. */
const nameOfWriter = (message: ChatMessage) =>
  message.person?.name ?? message.person?.email ?? message.author?.name ?? 'erxes';

const EditBox = ({ message, onDone }: { message: ChatMessage; onDone: () => void }) => {
  const { t } = useTranslation('chat');
  const { edit } = useMessageActions();
  // The box starts with the message's words and keeps its own; save reads them.
  const box = useRef<HTMLTextAreaElement>(null);

  // Editing starts with the caret at the end of the words being edited.
  useEffect(() => {
    const element = box.current;

    element?.focus();
    element?.setSelectionRange(element.value.length, element.value.length);
  }, []);

  const save = () => {
    const body = box.current?.value ?? message.body;

    if (!body.trim() || body === message.body) {
      onDone();

      return;
    }

    edit.mutate({ id: message.id, body }, { onSuccess: onDone });
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-background p-2 shadow-xs">
      <Textarea
        ref={box}
        variant="ghost"
        defaultValue={message.body}
        aria-label={t('edit', 'Edit message')}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onDone();

          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            save();
          }
        }}
      />
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-muted-foreground">
          {t('edit-hint', 'Enter to save, Esc to cancel')}
        </span>
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button size="sm" disabled={edit.isPending} onClick={save}>
          {t('save', 'Save')}
        </Button>
      </div>
    </div>
  );
};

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

/**
 * One message: the writer's picture and name (left out when it follows their previous one),
 * the text and files, reactions, its thread's summary and the hover toolbar.
 */
export const MessageItem = ({
  message,
  grouped,
  members,
  canManage,
  inThread = false,
  typers,
  highlighted = false,
  onOpenThread,
}: {
  message: ChatMessage;
  grouped: boolean;
  members: Map<string, User>;
  canManage: boolean;
  inThread?: boolean;
  typers?: Typer[];
  highlighted?: boolean;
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
        {editing ? (
          <EditBox message={message} onDone={() => setEditing(false)} />
        ) : (
          <MessageBody message={message} members={members} />
        )}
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
        {typers && typers.length > 0 && <TypingNote typers={typers} className="px-1.5" />}
      </div>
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

import type { User } from '@erxes/core-contract';
import { Badge, memberName } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { PersonAvatar } from './PersonAvatar';
import { useTyping } from './typing';
import { TypingDots } from './TypingDots';

/** More writers than this are counted, not named. */
const MAX_NAMED = 3;

const Face = ({
  member,
  face,
  className,
}: {
  member: User | undefined;
  face: 'xs' | 'md';
  className: string;
}) =>
  member ? (
    <PersonAvatar
      person={{ ...member, name: memberName(member) }}
      face={face}
      className={className}
    />
  ) : (
    <UserAvatar name="?" className={className} />
  );

/** One writer, laid out as the message that is about to take this place. */
const OneWriter = ({
  member,
  name,
  doing,
}: {
  member: User | undefined;
  name: string;
  doing: ReactNode;
}) => {
  const { t } = useTranslation('chat');

  return (
    <div className="flex gap-3" aria-hidden={!doing}>
      <div aria-hidden className="flex w-9 shrink-0 justify-center">
        <Face member={member} face="md" className="size-9" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-sm font-semibold text-foreground">{name}</span>
          {member?.kind === 'agent' && (
            <Badge variant="secondary" size="sm">
              {t('ai-employee', 'AI employee')}
            </Badge>
          )}
        </div>
        {doing || <TypingDots className="h-6" />}
      </div>
    </div>
  );
};

/** Who is writing in the conversation (or its thread) now, after its last message. */
export const TypingRow = ({
  channelId,
  threadId = null,
  messages,
  members,
  doing,
}: Pick<Parameters<typeof useTyping>[0], 'channelId' | 'messages'> & {
  threadId?: string | null;
  members: Map<string, User>;
  /** What the one writer does, in place of the dots. */
  doing?: ReactNode;
}) => {
  const { t } = useTranslation('chat');
  const writers = useTyping({ channelId, threadId, messages });
  const [first] = writers;

  if (!first) return null;

  const names = writers.map(({ userId }) => {
    const member = members.get(userId);

    return member ? memberName(member) : t('someone', 'Someone');
  });

  const label =
    writers.length > MAX_NAMED
      ? t('typing-count', '{{number}} people are typing…', { number: writers.length })
      : t('typing-many', '{{names}} are typing…', { names: names.join(', ') });

  return (
    <div className="px-5 pt-2.5 pb-0.5 action-enter">
      {writers.length === 1 ? (
        <>
          <span className="sr-only">
            {t('typing-one', '{{name}} is typing…', { name: names[0] })}
          </span>
          <OneWriter member={members.get(first.userId)} name={names[0] ?? ''} doing={doing} />
        </>
      ) : (
        <div className="flex h-9 items-center gap-2">
          <span className="flex -space-x-1" aria-hidden>
            {writers.slice(0, MAX_NAMED).map(({ userId }) => (
              <Face key={userId} member={members.get(userId)} face="xs" className="size-5" />
            ))}
          </span>
          <span className="truncate text-xs text-muted-foreground">{label}</span>
          <TypingDots />
        </div>
      )}
    </div>
  );
};

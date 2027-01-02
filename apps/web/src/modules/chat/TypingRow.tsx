import type { User } from '@erxes/core-contract';
import { memberName } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { PersonAvatar } from './PersonAvatar';
import { useTyping } from './typing';
import { TypingDots } from './TypingDots';
import { WriterRow } from './WriterRow';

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

  const writer = members.get(first.userId);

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
          <WriterRow
            face={<Face member={writer} face="md" className="size-9" />}
            name={names[0] ?? ''}
            kind={writer?.kind}
            aria-hidden={!doing}
          >
            {doing || <TypingDots className="h-6" />}
          </WriterRow>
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

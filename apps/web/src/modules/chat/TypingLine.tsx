import { cn, isAiMember, memberName } from 'erxes-ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { onTyping } from '~/lib/live';
import { useMemberMap } from './Reactions';

/** How long someone shows as typing after their last signal. */
const SHOWN_MS = 5000;

export interface Typer {
  userId: string;
  threadId: string | null;
  at: number;
}

export const useTyping = (channelId: string) => {
  const [typing, setTyping] = useState<Record<string, Typer>>({});

  useEffect(() => {
    const stop = onTyping((signal) => {
      if (signal.channelId !== channelId) return;

      const threadId = signal.threadId ?? null;

      setTyping((current) => ({
        ...current,
        [`${signal.userId}:${threadId ?? ''}`]: { userId: signal.userId, threadId, at: Date.now() },
      }));
    });

    return () => {
      stop();
    };
  }, [channelId]);

  useEffect(() => {
    if (!Object.keys(typing).length) return;

    const timer = setTimeout(() => {
      const now = Date.now();

      setTyping((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([, typer]) => now - typer.at < SHOWN_MS),
        ),
      );
    }, 1000);

    return () => clearTimeout(timer);
  }, [typing]);

  return Object.values(typing);
};

export const TypingNote = ({ typers, className }: { typers: Typer[]; className?: string }) => {
  const { t } = useTranslation('chat');
  const members = useMemberMap();

  const people = typers.map((typer) => members.get(typer.userId));

  const nameOf = (member: (typeof people)[number]) =>
    member ? memberName(member) : t('someone', 'Someone');

  const writing = people.filter((member) => !member || !isAiMember(member)).map(nameOf);
  const thinking = people.filter((member) => member && isAiMember(member)).map(nameOf);

  const lines = [
    writing.length === 1 && t('typing-one', '{{name}} is typing…', { name: writing[0] }),
    writing.length > 1 && t('typing-many', '{{names}} are typing…', { names: writing.join(', ') }),
    thinking.length === 1 && t('thinking-one', '{{name}} is thinking…', { name: thinking[0] }),
    thinking.length > 1 &&
      t('thinking-many', '{{names}} are thinking…', { names: thinking.join(', ') }),
  ].filter((line) => typeof line === 'string');

  if (!lines.length) return null;

  return (
    <span
      className={cn('flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground', className)}
    >
      <span className="flex gap-0.5" aria-hidden>
        <span className="size-1 animate-bounce rounded-full bg-muted-foreground" />
        <span className="size-1 animate-bounce rounded-full bg-muted-foreground delay-150" />
        <span className="size-1 animate-bounce rounded-full bg-muted-foreground delay-300" />
      </span>
      <span className="truncate">{lines.join(' · ')}</span>
    </span>
  );
};

/** Who is typing in the conversation now: names under the messages, gone after a few seconds. */
export const TypingLine = ({ channelId, threadId }: { channelId: string; threadId?: string }) => {
  const here = useTyping(channelId).filter((typer) => typer.threadId === (threadId ?? null));

  return (
    <div className="flex h-5 items-center px-1" aria-live="polite">
      <TypingNote typers={here} />
    </div>
  );
};

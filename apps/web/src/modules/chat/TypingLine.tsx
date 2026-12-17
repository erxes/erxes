import { memberName } from 'erxes-ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { onTyping } from '~/lib/live';
import { useMemberMap } from './Reactions';

/** How long someone shows as typing after their last signal. */
const SHOWN_MS = 5000;

/** Who is typing in the conversation now: names under the messages, gone after a few seconds. */
export const TypingLine = ({ channelId }: { channelId: string }) => {
  const { t } = useTranslation('chat');
  const members = useMemberMap();
  const [typing, setTyping] = useState<Record<string, number>>({});

  useEffect(() => {
    const stop = onTyping((signal) => {
      if (signal.channelId !== channelId) return;

      setTyping((current) => ({ ...current, [signal.userId]: Date.now() }));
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
        Object.fromEntries(Object.entries(current).filter(([, at]) => now - at < SHOWN_MS)),
      );
    }, 1000);

    return () => clearTimeout(timer);
  }, [typing]);

  const names = Object.keys(typing).map((id) => {
    const member = members.get(id);

    return member ? memberName(member) : t('someone', 'Someone');
  });

  return (
    <div
      className="flex h-5 items-center gap-1.5 px-1 text-xs text-muted-foreground"
      aria-live="polite"
    >
      {names.length > 0 && (
        <>
          <span className="flex gap-0.5" aria-hidden>
            <span className="size-1 animate-bounce rounded-full bg-muted-foreground" />
            <span className="size-1 animate-bounce rounded-full bg-muted-foreground delay-150" />
            <span className="size-1 animate-bounce rounded-full bg-muted-foreground delay-300" />
          </span>
          <span className="truncate">
            {names.length === 1
              ? t('typing-one', '{{name}} is typing…', { name: names[0] })
              : t('typing-many', '{{names}} are typing…', { names: names.join(', ') })}
          </span>
        </>
      )}
    </div>
  );
};

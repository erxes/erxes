import type { AssistantMessagePart, AssistantSender } from '@erxes/core-contract';
import { cn } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { useSession } from '~/modules/auth/session';
import { CopyButton } from './CopyButton';
import { MessageAttachments } from './MessageAttachments';

/** A message in a chat the team shares: its writer's face and name, then what they wrote. */
export const TeamMessage = ({
  sender,
  parts,
  text,
  words,
  children,
}: {
  /** Null when nothing says who wrote it. */
  sender: AssistantSender | null;
  parts: AssistantMessagePart[];
  /** What the copy button copies. */
  text: string;
  /** The same text with its mentions drawn. */
  words: ReactNode;
  /** What goes under the words. */
  children: ReactNode;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'participants' });
  const { user } = useSession();
  const mine = sender?.id === user.id;
  const name = sender?.name ?? t('teammate', 'A teammate');

  return (
    <div className="group flex min-w-0 gap-2">
      <UserAvatar name={name} src={sender?.avatarUrl} className="size-6 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex h-6 items-center gap-1.5">
          <span className="truncate text-xs font-medium text-foreground">{name}</span>
          {mine && <span className="text-xs text-muted-foreground">{t('you', 'You')}</span>}
          {text && (
            <span className="ml-auto opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
              <CopyButton text={text} />
            </span>
          )}
        </div>
        <MessageAttachments parts={parts} align="start" />
        {text && (
          <p
            className={cn(
              'w-fit max-w-full rounded-2xl rounded-tl-sm border px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap @xl/chat:text-lg @xl/chat:leading-6',
              mine ? 'border-primary/20 bg-primary/5' : 'border-border/40 bg-muted/75',
            )}
          >
            {words}
          </p>
        )}
        {children}
      </div>
    </div>
  );
};

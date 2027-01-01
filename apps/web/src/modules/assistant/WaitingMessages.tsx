import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconX } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { IconAction } from './IconAction';
import { UserMessage } from './UserMessage';
import type { WaitingMessage } from './waitingMessages';

/** Under the reply being written: what was sent meanwhile, and when the reply reads it. */
export const WaitingMessages = ({
  threadId,
  waiting,
}: {
  threadId: string | null;
  waiting: WaitingMessage[];
}) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();

  const withdraw = useMutation(
    orpc.assistant.withdraw.mutationOptions({
      onSuccess: ({ withdrawn }) => {
        if (!withdrawn) toast({ title: t('waiting.read', 'It already read this message') });
      },
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
    }),
  );

  if (!waiting.length) return null;

  return (
    <ul aria-label={t('waiting.label', 'Waiting messages')} className="mt-6 flex flex-col gap-3">
      {waiting.map(({ id, parts, when }, index) => (
        <li key={id ?? 'outgoing'} className="flex flex-col gap-1 opacity-70">
          <UserMessage parts={parts} postedBy={null} />
          <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
            {when === 'steer'
              ? t('waiting.steer', 'It reads this after its current step')
              : t('waiting.queued', 'Queued, number {{number}}', { number: index + 1 })}
            {threadId && id !== null && (
              <IconAction
                label={t('waiting.withdraw', 'Take back')}
                onClick={() => withdraw.mutate({ id: threadId, messageId: id })}
              >
                <IconX />
              </IconAction>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
};

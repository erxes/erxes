import type { AssistantWorkGiven } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { IconArrowBackUp, IconCheck, IconClockPause } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, DropdownMenu, useToast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WordsForm } from './WordsForm';

const morningIn = (days: number) => {
  const date = new Date();

  date.setDate(date.getDate() + days);
  date.setHours(9, 0, 0, 0);

  return date;
};

const inThreeHours = () => new Date(Date.now() + 3 * 3600 * 1000);

const nextMonday = () => morningIn((8 - new Date().getDay()) % 7 || 7);

const Snooze = ({ busy, onSnooze }: { busy: boolean; onSnooze: (until: string) => void }) => {
  const { t } = useTranslation('common', { keyPrefix: 'assistant-work' });

  const times = [
    { key: 'hours', label: t('snooze-hours', 'In 3 hours'), at: inThreeHours },
    { key: 'day', label: t('snooze-day', 'Tomorrow at 9:00'), at: () => morningIn(1) },
    { key: 'week', label: t('snooze-week', 'Monday at 9:00'), at: nextMonday },
  ];

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger render={<Button variant="ghost" tone="muted" disabled={busy} />}>
        <IconClockPause />
        {t('snooze', 'Snooze')}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start">
        {times.map(({ key, label, at }) => (
          <DropdownMenu.Item key={key} onClick={() => onSnooze(at().toISOString())}>
            {label}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** What a member does with a work that waits for them: take it, send it back, or see it later. */
export const InboxActions = ({ work }: { work: AssistantWorkGiven }) => {
  const { t } = useTranslation('common', { keyPrefix: 'assistant-work' });
  const client = useQueryClient();
  const { toast } = useToast();
  const [redoing, setRedoing] = useState(false);

  const options = {
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: orpc.assistantWorks.key() });
      void client.invalidateQueries({ queryKey: orpc.notifications.key() });
    },
    onError: (error: Error) => toast({ variant: 'destructive', title: messageOf(error) }),
  };

  const review = useMutation(orpc.assistantWorks.review.mutationOptions(options));
  const snooze = useMutation(orpc.assistantWorks.snooze.mutationOptions(options));
  const redo = useMutation(orpc.assistantWorks.redo.mutationOptions(options));
  const busy = review.isPending || snooze.isPending || redo.isPending;
  const blocked = work.status === 'blocked';

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {work.status !== 'needs_you' && (
        <>
          <Button variant="outline" disabled={busy} onClick={() => review.mutate({ id: work.id })}>
            {!blocked && <IconCheck />}
            {blocked ? t('dismiss', 'Dismiss') : t('accept', 'Accept')}
          </Button>
          <Button
            variant="ghost"
            tone="muted"
            aria-expanded={redoing}
            onClick={() => setRedoing(!redoing)}
          >
            <IconArrowBackUp />
            {blocked ? t('try-again', 'Try again') : t('send-back', 'Send back')}
          </Button>
        </>
      )}
      <Snooze busy={busy} onSnooze={(until) => snooze.mutate({ id: work.id, until })} />
      {redoing && (
        <div className="flex basis-full">
          <WordsForm
            label={t('redo-label', 'What should it do differently?')}
            send={t('redo', 'Send')}
            busy={busy}
            onSend={(note) => redo.mutate({ id: work.id, note })}
          />
        </div>
      )}
    </div>
  );
};

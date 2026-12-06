import { IconChevronRight, IconUserPlus, IconX } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Input, Spinner, TextOverflowTooltip, toast } from 'erxes-ui';
import { type ChangeEvent, type KeyboardEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { ONBOARDING_NS } from '../i18n';

const emailSchema = z.email();

const useInviteEmails = (onSent: () => void) => {
  const client = useQueryClient();
  const { t } = useTranslation(ONBOARDING_NS);

  return useMutation({
    mutationFn: (emails: string[]) =>
      Promise.all(
        emails.map((email) =>
          orpc.users.invite.call({ email }).then(
            () => ({ email, error: null }),
            (error: unknown) => ({ email, error }),
          ),
        ),
      ),
    onSuccess: (outcomes) => {
      const failed = outcomes.filter((outcome) => outcome.error !== null);
      const sent = outcomes.length - failed.length;
      const [firstFailure] = failed;

      if (sent) {
        toast({ title: t('invite-sent', { count: sent }), variant: 'success' });
        onSent();
      }

      if (firstFailure) {
        toast({
          title: t('invite-failed', { emails: failed.map((outcome) => outcome.email).join(', ') }),
          description: messageOf(firstFailure.error),
          variant: 'destructive',
        });
      }

      return client.invalidateQueries({ queryKey: orpc.users.key() });
    },
  });
};

const useEmailChips = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const [emails, setEmails] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const problemWith = (email: string) => {
    if (!emailSchema.safeParse(email).success) return t('invalid-email');

    return emails.includes(email) ? t('email-added') : null;
  };

  const add = (value: string) => {
    const email = value.trim();

    if (!email) return;

    const problem = problemWith(email);

    setError(problem ?? '');

    if (problem) return;

    setEmails([...emails, email]);
    setText('');
  };

  const collect = () => {
    const typed = text.trim();
    const problem = typed ? problemWith(typed) : null;

    if (problem) {
      setError(problem);

      return [];
    }

    return typed ? [...emails, typed] : emails;
  };

  return {
    emails,
    text,
    error,
    collect,
    clear: () => {
      setEmails([]);
      setText('');
    },
    remove: (email: string) => setEmails(emails.filter((entry) => entry !== email)),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === ',' || event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        add(text);
      }
    },
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const { value } = event.target;

      setError('');

      if (value.endsWith(',') || value.endsWith(' ')) add(value.slice(0, -1));
      else setText(value);
    },
  };
};

const EmailChips = ({
  emails,
  onRemove,
}: {
  emails: string[];
  onRemove: (email: string) => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <ul className="flex flex-wrap gap-1.5">
      {emails.map((email) => (
        <li key={email} className="max-w-full">
          <Badge variant="secondary">
            <TextOverflowTooltip value={email} />
            <button
              type="button"
              onClick={() => onRemove(email)}
              aria-label={t('remove-email', { email })}
              className="shrink-0 rounded-sm p-0.5 hover:bg-secondary-foreground/20"
            >
              <IconX className="size-3" />
            </button>
          </Badge>
        </li>
      ))}
    </ul>
  );
};

export const InviteCard = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const chips = useEmailChips();
  const invite = useInviteEmails(chips.clear);

  const send = () => {
    const emails = chips.collect();

    if (emails.length) invite.mutate(emails);
  };

  return (
    <details className="group rounded-xl border bg-background">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
        <IconUserPlus className="size-4 text-muted-foreground" />
        <span className="flex-1">{t('invite-title')}</span>
        <IconChevronRight className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
      </summary>
      <div className="flex flex-col gap-2 px-3 pb-3">
        <Input
          inputMode="email"
          autoComplete="off"
          aria-label={t('invite-title')}
          placeholder={t('invite-placeholder')}
          value={chips.text}
          onChange={chips.onChange}
          onKeyDown={chips.onKeyDown}
          aria-invalid={Boolean(chips.error)}
        />
        {chips.error && <p className="text-xs text-destructive-text">{chips.error}</p>}
        {chips.emails.length > 0 && <EmailChips emails={chips.emails} onRemove={chips.remove} />}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={send}
          disabled={invite.isPending || (!chips.emails.length && !chips.text.trim())}
        >
          {invite.isPending && <Spinner size="sm" />}
          {t('invite-send')}
        </Button>
      </div>
    </details>
  );
};

import type { AgentEscalation, AssistantWork } from '@erxes/core-contract';
import { memberQueries, messageOf, orpc } from '@erxes/core-contract/client';
import { IconCheck, IconClockX, IconLock, IconRefresh, IconSend, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  IconTip,
  Input,
  memberName,
  Spinner,
  Textarea,
  useMembersById,
} from 'erxes-ui';
import { useState } from 'react';
import type { useTranslation } from 'react-i18next';

type T = ReturnType<typeof useTranslation<'common', 'assistant-work'>>['t'];

/** A permission action as the role editor names it; null while the names load or fail. */
export const PermissionLabel = ({ action, t }: { action: string; t: T }) => {
  const catalog = useQuery(orpc.roles.permissions.queryOptions());

  if (catalog.isPending)
    return (
      <span className="animate-pulse" aria-busy>
        …
      </span>
    );

  if (catalog.isError)
    return (
      <span className="inline-flex items-center gap-1 text-destructive-text">
        {t('labels-failed', 'Couldn’t load')}
        <IconTip label={t('retry', 'Retry')}>
          <Button
            variant="ghost"
            size="icon"
            tone="muted"
            className="size-5"
            aria-label={t('retry', 'Retry')}
            onClick={() => void catalog.refetch()}
          >
            <IconRefresh />
          </Button>
        </IconTip>
      </span>
    );

  const entry = catalog.data.data.find((one) => one.action === action);

  return <span>{entry?.label ?? t('unknown-permission', 'A permission no longer offered')}</span>;
};

const useRefresh = () => {
  const client = useQueryClient();

  return () => client.invalidateQueries({ queryKey: orpc.assistantWorks.key() });
};

const Failed = ({ error }: { error: Error | null }) =>
  error ? <p className="text-xs text-destructive-text">{messageOf(error)}</p> : null;

const Ask = ({ work, t }: { work: AssistantWork; t: T }) => {
  const refresh = useRefresh();
  const ask = useMutation(orpc.assistantWorks.escalate.mutationOptions({ onSuccess: refresh }));

  if (!work.denied) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button
          variant="outline"
          disabled={ask.isPending}
          onClick={() => ask.mutate({ id: work.id })}
        >
          {ask.isPending ? <Spinner size="sm" /> : <IconLock />}
          {t('ask-who-can', 'Ask who can')}
        </Button>
        <span className="text-muted-foreground">
          <PermissionLabel action={work.denied.permission} t={t} />
        </span>
      </div>
      <Failed error={ask.error} />
    </div>
  );
};

const Decide = ({ escalation, asker, t }: { escalation: AgentEscalation; asker: string; t: T }) => {
  const refresh = useRefresh();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [declining, setDeclining] = useState(false);
  const share = useMutation(orpc.assistantWorks.share.mutationOptions({ onSuccess: refresh }));
  const decline = useMutation(orpc.assistantWorks.decline.mutationOptions({ onSuccess: refresh }));

  if (declining)
    return (
      <div className="flex flex-col gap-2">
        <Input
          value={note}
          maxLength={1000}
          aria-label={t('decline-note', 'Note')}
          placeholder={t('decline-placeholder', 'Why not, for {{name}}', { name: asker })}
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="flex items-center gap-1.5">
          <Button
            variant="destructive"
            disabled={!note.trim() || decline.isPending}
            onClick={() => decline.mutate({ id: escalation.id, note })}
          >
            {t('decline', 'Decline')}
          </Button>
          <Button variant="ghost" onClick={() => setDeclining(false)}>
            {t('cancel', 'Cancel')}
          </Button>
        </div>
        <Failed error={decline.error} />
      </div>
    );

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        rows={3}
        value={text}
        maxLength={4000}
        aria-label={t('answer', 'Answer')}
        placeholder={t('answer-placeholder', 'What {{name}} gets', { name: asker })}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex items-center gap-1.5">
        <Button
          disabled={!text.trim() || share.isPending}
          onClick={() => share.mutate({ id: escalation.id, text })}
        >
          {share.isPending ? <Spinner size="sm" /> : <IconSend />}
          {t('share', 'Share')}
        </Button>
        <Button variant="ghost" onClick={() => setDeclining(true)}>
          <IconX />
          {t('decline', 'Decline')}
        </Button>
      </div>
      <Failed error={share.error} />
    </div>
  );
};

const Decided = ({ escalation, by, t }: { escalation: AgentEscalation; by: string; t: T }) => {
  if (escalation.status === 'expired')
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <IconClockX aria-hidden className="size-4" />
        {t('expired', 'Nobody answered in 7 days')}
      </p>
    );

  const shared = escalation.status === 'shared';
  const said = shared ? escalation.sharedText : escalation.note;

  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="flex items-center gap-1.5 font-medium">
        {shared ? (
          <IconCheck aria-hidden className="size-4 text-success" />
        ) : (
          <IconX aria-hidden className="size-4 text-destructive-text" />
        )}
        {shared
          ? t('shared-by', '{{name}} shared', { name: by })
          : t('declined-by', '{{name}} declined', { name: by })}
      </p>
      {said && <p className="whitespace-pre-wrap text-muted-foreground">{said}</p>}
    </div>
  );
};

const Request = ({ escalation, t }: { escalation: AgentEscalation; t: T }) => {
  const people = useMembersById([escalation.askerId, escalation.decidedBy], memberQueries);
  const asker = people.get(escalation.askerId);
  const decider = escalation.decidedBy ? people.get(escalation.decidedBy) : undefined;
  const someone = t('someone', 'A teammate');
  const askerName = asker ? memberName(asker) : someone;

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-background p-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <IconLock aria-hidden className="size-4 flex-none text-muted-foreground" />
        <span className="font-medium">{askerName}</span>
        <Badge variant="muted">
          <PermissionLabel action={escalation.permission} t={t} />
        </Badge>
        {escalation.status === 'open' && (
          <Badge variant="warning" className="ml-auto">
            {t('waiting', 'Waiting')}
          </Badge>
        )}
      </div>
      {escalation.canDecide && <Decide escalation={escalation} asker={askerName} t={t} />}
      {escalation.status !== 'open' && (
        <Decided escalation={escalation} by={decider ? memberName(decider) : someone} t={t} />
      )}
    </div>
  );
};

/** Asking who holds what the AI employee was refused, and their answer, on the record's card. */
export const Escalation = ({ work, t }: { work: AssistantWork; t: T }) => (
  <>
    {work.escalation && <Request escalation={work.escalation} t={t} />}
    {work.canEscalate && <Ask work={work} t={t} />}
  </>
);

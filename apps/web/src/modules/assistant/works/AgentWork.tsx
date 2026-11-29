import type { AssistantWork } from '@erxes/core-contract';
import { memberQueries, messageOf, orpc } from '@erxes/core-contract/client';
import {
  IconCircle,
  IconCircleCheck,
  IconLoader2,
  IconLock,
  IconMessageCircle,
  IconPlayerStop,
  IconShieldCog,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, PanelSection, type RecordAgentWorkProps, useMembersById } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { liveOptions } from '~/lib/live';
import { paths } from '~/lib/paths';
import { useTeamAgent } from '~/modules/settings/agents/useTeamAgent';

type T = (key: string, fallback: string) => string;

const STATES = {
  working: { variant: 'info', key: 'working', label: 'Working' },
  needs_you: { variant: 'warning', key: 'needs-you', label: 'Needs you' },
  blocked: { variant: 'destructive', key: 'blocked', label: 'Agent blocked' },
  done: { variant: 'success', key: 'done', label: 'Done' },
  stopped: { variant: 'muted', key: 'stopped', label: 'Stopped' },
} as const;

const StateBadge = ({ work, t }: { work: AssistantWork; t: T }) => {
  const state =
    work.status === 'needs_you' && !work.canAnswer
      ? { variant: 'muted' as const, key: 'cant-approve', label: 'You can’t approve' }
      : STATES[work.status];

  return <Badge variant={state.variant}>{t(state.key, state.label)}</Badge>;
};

const Steps = ({ steps }: { steps: AssistantWork['steps'] }) => (
  <ol className="flex flex-col gap-1 text-sm">
    {steps.map((step) => (
      <li key={step.title} className="flex items-center gap-1.5">
        {step.done ? (
          <IconCircleCheck aria-hidden className="size-3.5 text-success" />
        ) : (
          <IconCircle aria-hidden className="size-3.5 text-muted-foreground" />
        )}
        <span className={step.done ? 'text-muted-foreground line-through' : ''}>{step.title}</span>
      </li>
    ))}
  </ol>
);

const Question = ({ work }: { work: AssistantWork }) => {
  const client = useQueryClient();
  const catalog = useQuery(orpc.roles.permissions.queryOptions());

  const labelOf = (action: string) =>
    catalog.data?.data.find((entry) => entry.action === action)?.label ?? action;

  const answer = useMutation(
    orpc.assistantWorks.answer.mutationOptions({
      onSuccess: () => client.invalidateQueries({ queryKey: orpc.assistantWorks.key() }),
    }),
  );

  if (!work.question) return null;

  return (
    <div className="flex flex-col gap-2 rounded-md border bg-accent/40 p-2">
      <p className="text-sm">{work.question.text}</p>
      <div className="flex flex-wrap gap-1.5">
        {work.question.options.map((option) => (
          <Button
            key={option}
            size="sm"
            variant="outline"
            disabled={!work.canAnswer || answer.isPending}
            onClick={() => answer.mutate({ id: work.id, option })}
          >
            {option}
          </Button>
        ))}
      </div>
      {!work.canAnswer && work.question.permission && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <IconLock aria-hidden className="size-3" />
          {labelOf(work.question.permission)}
        </p>
      )}
      {answer.isError && <p className="text-xs text-destructive-text">{messageOf(answer.error)}</p>}
    </div>
  );
};

const Outcome = ({ work, t }: { work: AssistantWork; t: T }) => {
  const agent = useTeamAgent(work.agentId);

  if (work.hidden)
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <IconLock aria-hidden className="size-3.5" />
        {t('answer-hidden', 'Hidden: it used access your role doesn’t have')}
      </p>
    );

  return (
    <>
      {work.result && <p className="text-sm whitespace-pre-wrap break-words">{work.result}</p>}
      {work.denied?.lacking === 'agent' && agent && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          nativeButton={false}
          render={<Link to={paths.settings.agentOf(agent.id)} />}
        >
          <IconShieldCog />
          {t('open-access', 'Open its access')}
        </Button>
      )}
    </>
  );
};

const Footer = ({ work, t }: { work: AssistantWork; t: T }) => {
  const client = useQueryClient();

  const stop = useMutation(
    orpc.assistantWorks.stop.mutationOptions({
      onSuccess: () => client.invalidateQueries({ queryKey: orpc.assistantWorks.key() }),
    }),
  );

  const open = work.status === 'working' || work.status === 'needs_you';

  return (
    <div className="flex items-center gap-1">
      {work.status === 'working' && (
        <IconLoader2 aria-hidden className="size-3.5 animate-spin text-muted-foreground" />
      )}
      {work.threadId && (
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link to={paths.assistantThread(work.threadId)} />}
        >
          <IconMessageCircle />
          {t('open-chat', 'Chat')}
        </Button>
      )}
      {open && (
        <Button
          variant="ghost"
          size="sm"
          tone="muted"
          disabled={stop.isPending}
          onClick={() => stop.mutate({ recordType: work.recordType, recordId: work.recordId })}
        >
          <IconPlayerStop />
          {t('stop', 'Stop')}
        </Button>
      )}
    </div>
  );
};

export const AgentWork = ({ type, id }: RecordAgentWorkProps) => {
  const { t } = useTranslation('common', { keyPrefix: 'assistant-work' });

  const work = useQuery(
    orpc.assistantWorks.get.queryOptions({
      input: { recordType: type, recordId: id },
      ...liveOptions([`timeline:${type}:${id}`]),
    }),
  );

  const agentId = work.data?.agentId;
  const agent = useMembersById([agentId], memberQueries).get(agentId ?? '');

  if (!work.data) return null;

  return (
    <PanelSection title={agent?.fullName ?? t('title', 'Agent')} nested>
      <div className="flex flex-col gap-2">
        <StateBadge work={work.data} t={t} />
        {work.data.steps.length > 0 && <Steps steps={work.data.steps} />}
        {work.data.status === 'needs_you' && <Question work={work.data} />}
        {(work.data.status === 'done' || work.data.status === 'blocked') && (
          <Outcome work={work.data} t={t} />
        )}
        <Footer work={work.data} t={t} />
      </div>
    </PanelSection>
  );
};

import type { AssistantWork } from '@erxes/core-contract';
import { memberQueries, messageOf, orpc } from '@erxes/core-contract/client';
import {
  IconAlertTriangle,
  IconCircleHalf2,
  IconCheck,
  IconLock,
  IconPlayerStop,
  IconQuestionMark,
  IconShieldCog,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  cn,
  Collapsible,
  IconTip,
  memberName,
  RelativeDateDisplay,
  useMembersById,
} from 'erxes-ui';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { UserAvatar } from '~/components/UserAvatar';
import { liveOptions } from '~/lib/live';
import { paths } from '~/lib/paths';
import { useTeamAgent } from '~/modules/settings/agents/useTeamAgent';
import { Markdown } from '../Markdown';
import { LiveDot, Progress, Segments, StepList } from './AgentSteps';
import { Escalation, PermissionLabel } from './Escalation';

type T = ReturnType<typeof useTranslation<'common', 'assistant-work'>>['t'];

const STATES = {
  working: { variant: 'default', key: 'working', label: 'Working' },
  needs_you: { variant: 'warning', key: 'needs-you', label: 'Needs you' },
  blocked: { variant: 'destructive', key: 'blocked', label: 'Couldn’t finish' },
  done: { variant: 'success', key: 'done', label: 'Done' },
  partial: { variant: 'warning', key: 'partial', label: 'Partly done' },
  stopped: { variant: 'muted', key: 'stopped', label: 'Stopped' },
} as const;

const StatusIcon = ({ status }: { status: AssistantWork['status'] }) => {
  switch (status) {
    case 'working':
      return <LiveDot />;
    case 'needs_you':
      return <IconQuestionMark aria-hidden />;
    case 'blocked':
      return <IconAlertTriangle aria-hidden />;
    case 'done':
      return <IconCheck aria-hidden />;
    case 'partial':
      return <IconCircleHalf2 aria-hidden />;
    case 'stopped':
      return <IconPlayerStop aria-hidden />;
  }
};

const StatusPill = ({ work, t }: { work: AssistantWork; t: T }) => {
  const state =
    work.status === 'needs_you' && !work.canAnswer
      ? { variant: 'muted' as const, key: 'cant-approve', label: 'You can’t approve' }
      : STATES[work.status];

  return (
    <Badge variant={state.variant} className="flex-none">
      <StatusIcon status={work.status} />
      {t(state.key, state.label)}
    </Badge>
  );
};

const Question = ({ work, t }: { work: AssistantWork; t: T }) => {
  const client = useQueryClient();

  const answer = useMutation(
    orpc.assistantWorks.answer.mutationOptions({
      onSuccess: () => client.invalidateQueries({ queryKey: orpc.assistantWorks.key() }),
    }),
  );

  if (!work.question) return null;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-base font-medium">{work.question.text}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {work.question.options.map((option) => (
          <Button
            key={option}
            variant="outline"
            disabled={!work.canAnswer || answer.isPending}
            onClick={() => answer.mutate({ id: work.id, option })}
          >
            {option}
          </Button>
        ))}
        <Actions work={work} t={t} />
      </div>
      {!work.canAnswer && work.question.permission && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <IconLock aria-hidden className="size-3" />
          <PermissionLabel action={work.question.permission} t={t} />
        </p>
      )}
      {answer.isError && <p className="text-xs text-destructive-text">{messageOf(answer.error)}</p>}
    </div>
  );
};

const Result = ({ text, t }: { text: string; t: T }) => {
  const box = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const node = box.current;

    if (node) setLong(node.scrollHeight > node.clientHeight + 1);
  }, []);

  return (
    <div className="flex flex-col gap-1">
      <div
        ref={box}
        className={cn(
          'relative [&_li]:rounded-md [&_li]:bg-accent [&_li]:px-2 [&_li]:py-0.5 [&_ul]:flex [&_ul]:list-none [&_ul]:flex-wrap [&_ul]:gap-1.5 [&_ul]:pl-0',
          !open && 'max-h-48 overflow-hidden',
          !open &&
            long &&
            'after:absolute after:inset-x-0 after:bottom-0 after:h-8 after:bg-linear-to-t after:from-card',
        )}
      >
        <Markdown text={text} streaming={false} />
      </div>
      {long && (
        <Button
          variant="ghost"
          size="sm"
          tone="muted"
          className="-ml-2 self-start"
          onClick={() => setOpen(!open)}
        >
          {open ? t('show-less', 'Show less') : t('show-more', 'Show more')}
        </Button>
      )}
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
      {work.result && <Result key={work.result} text={work.result} t={t} />}
      {work.denied && (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <IconLock aria-hidden className="size-3.5 flex-none" />
          {work.denied.lacking === 'agent'
            ? t('agent-lacks', 'Its access lacks')
            : t('member-lacks', 'Needs')}
          <span aria-hidden>·</span>
          <PermissionLabel action={work.denied.permission} t={t} />
        </p>
      )}
      {work.denied?.lacking === 'agent' && agent && (
        <Button
          variant="outline"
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

const Actions = ({ work, t }: { work: AssistantWork; t: T }) => {
  const client = useQueryClient();

  const stop = useMutation(
    orpc.assistantWorks.stop.mutationOptions({
      onSuccess: () => client.invalidateQueries({ queryKey: orpc.assistantWorks.key() }),
    }),
  );

  const open = work.status === 'working' || work.status === 'needs_you';

  return (
    <div className="ml-auto flex items-center">
      {open && (
        <IconTip label={t('stop', 'Stop')}>
          <Button
            variant="ghost"
            size="icon"
            tone="muted"
            aria-label={t('stop', 'Stop')}
            disabled={stop.isPending}
            onClick={() => stop.mutate({ recordType: work.recordType, recordId: work.recordId })}
          >
            <IconPlayerStop />
          </Button>
        </IconTip>
      )}
    </div>
  );
};

const Footer = ({ work, t }: { work: AssistantWork; t: T }) => {
  const steps = work.steps.length > 0;

  if (work.status === 'needs_you') return null;

  return (
    <Collapsible className="flex flex-col">
      <div className="flex items-center">
        {steps && (
          <Collapsible.Trigger
            render={<Button variant="ghost" size="sm" tone="muted" className="-ml-2" />}
          >
            <Collapsible.TriggerIcon className="size-2.5" />
            {t('steps', { count: work.steps.length, defaultValue: '{{count}} steps' })}
          </Collapsible.Trigger>
        )}
        <Actions work={work} t={t} />
      </div>
      {steps && (
        <Collapsible.Panel>
          <StepList steps={work.steps} working={work.status === 'working'} />
        </Collapsible.Panel>
      )}
    </Collapsible>
  );
};

/** An AI employee's work on a record: its steps, question, request and outcome. */
export const AgentWork = ({ type, id }: { type: string; id: string }) => {
  const { t } = useTranslation('common', { keyPrefix: 'assistant-work' });

  const query = useQuery(
    orpc.assistantWorks.get.queryOptions({
      input: { recordType: type, recordId: id },
      ...liveOptions([`timeline:${type}:${id}`]),
    }),
  );

  const work = query.data;
  const agent = useMembersById([work?.agentId], memberQueries).get(work?.agentId ?? '');

  if (!work) return null;

  const name = agent ? memberName(agent) : t('title', 'AI employee');
  const finished = work.status === 'done' || work.status === 'partial' || work.status === 'blocked';
  const live = work.status === 'working' || work.status === 'needs_you';

  return (
    <section className="py-2">
      <div
        className={cn(
          'flex flex-col gap-4 rounded-xl border bg-card p-4',
          work.status === 'working' && 'agent-glow',
          work.status === 'needs_you' && work.canAnswer && 'border-warning/50',
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar name={name} src={agent?.avatarUrl} size="xl" className="size-9 flex-none" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold">{name}</span>
            {!live && (
              <span className="truncate text-xs text-muted-foreground">
                <RelativeDateDisplay value={work.updatedAt}>
                  <RelativeDateDisplay.Value value={work.updatedAt} />
                </RelativeDateDisplay>
              </span>
            )}
          </div>
          <StatusPill work={work} t={t} />
        </div>
        {work.status === 'working' && <Progress steps={work.steps} />}
        {work.status === 'needs_you' && <Question work={work} t={t} />}
        {finished && work.status !== 'done' && work.steps.length > 0 && (
          <Segments steps={work.steps} />
        )}
        {finished && <Outcome work={work} t={t} />}
        <Escalation work={work} t={t} />
        <Footer work={work} t={t} />
      </div>
    </section>
  );
};

import type { AssistantWork } from '@erxes/core-contract';
import { memberQueries, orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { Button, cn, Collapsible, memberName, RelativeDateDisplay, useMembersById } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { liveOptions } from '~/lib/live';
import { Progress, Segments, StepList } from './AgentSteps';
import { AskEmployee } from './AskEmployee';
import { Escalation } from './Escalation';
import { WorkActions, WorkOutcome, WorkQuestion, WorkStatus, type WorkT } from './WorkParts';

const Footer = ({ work, t }: { work: AssistantWork; t: WorkT }) => {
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
        <WorkActions work={work} t={t} />
      </div>
      {steps && (
        <Collapsible.Panel>
          <StepList steps={work.steps} working={work.status === 'working'} />
        </Collapsible.Panel>
      )}
    </Collapsible>
  );
};

/** An AI employee's work on a record: its steps, question, request and outcome, or a line to ask for some. */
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

  if (!work) return query.isPending ? null : <AskEmployee type={type} id={id} />;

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
          <WorkStatus work={work} t={t} />
        </div>
        {work.status === 'working' && <Progress steps={work.steps} />}
        {work.status === 'needs_you' && <WorkQuestion work={work} t={t} />}
        {finished && work.status !== 'done' && work.steps.length > 0 && (
          <Segments steps={work.steps} />
        )}
        {finished && <WorkOutcome work={work} t={t} />}
        <Escalation work={work} t={t} />
        <Footer work={work} t={t} />
      </div>
      {!live && <AskEmployee type={type} id={id} />}
    </section>
  );
};

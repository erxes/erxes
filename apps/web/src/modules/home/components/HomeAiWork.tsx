import type { AssistantWorkGiven } from '@erxes/core-contract';
import { IconArrowUpRight } from '@tabler/icons-react';
import { Button, cn, RelativeDateDisplay } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import { useGivenWorks } from '~/modules/assistant/works/useGivenWorks';
import { WorkOutcome, WorkQuestion, WorkStatus } from '~/modules/assistant/works/WorkParts';
import { HOME_NS } from '../i18n';
import { needsMember } from '../needsMember';
import { type Employee, useEmployees } from '../useEmployees';
import { HomeTeamInvite, HomeTeamStrip } from './HomeTeamStrip';

interface WorkProps {
  work: AssistantWorkGiven;
  employees: Employee[];
}

const Card = ({
  title,
  count,
  empty,
  children,
}: {
  title: string;
  count: number;
  empty: string;
  children: ReactNode;
}) => (
  <section className="flex min-w-0 flex-col rounded-xl border bg-card shadow-xs">
    <header className="flex h-11 shrink-0 items-center gap-2 border-b px-4">
      <h2 className="truncate text-sm font-semibold">{title}</h2>
      {count > 0 && <span className="text-sm text-muted-foreground tabular-nums">{count}</span>}
    </header>
    {count === 0 ? (
      <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p>
    ) : (
      <ul className="flex flex-col divide-y">{children}</ul>
    )}
  </section>
);

/** Who works on which record, and the way to it. */
const WorkHead = ({ work, employees }: WorkProps) => {
  const { t } = useTranslation(HOME_NS);
  const { t: workT } = useTranslation('common', { keyPrefix: 'assistant-work' });
  const employee = employees.find((row) => row.id === work.agentId);

  return (
    <div className="flex min-w-0 items-start gap-3 sm:items-center">
      <AgentBloub appearance={employee?.look ?? agentAppearance()} size="sm" />
      {/* On a phone the state goes under the names, which then have the width to show the time. */}
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex w-full min-w-0 flex-col sm:flex-1">
          <span className="truncate text-sm font-medium">{work.recordName ?? work.agentName}</span>
          <span className="truncate text-xs text-muted-foreground">
            {work.agentName}
            <span aria-hidden> · </span>
            <RelativeDateDisplay value={work.updatedAt}>
              <RelativeDateDisplay.Value value={work.updatedAt} />
            </RelativeDateDisplay>
          </span>
        </div>
        <WorkStatus work={work} t={workT} />
      </div>
      {work.link?.startsWith('/') && (
        <Button
          variant="ghost"
          size="icon"
          tone="muted"
          aria-label={t('work.open')}
          nativeButton={false}
          render={<Link to={work.link} />}
        >
          <IconArrowUpRight />
        </Button>
      )}
    </div>
  );
};

const NeedsRow = ({ work, employees }: WorkProps) => {
  const { t } = useTranslation('common', { keyPrefix: 'assistant-work' });

  return (
    <li className={cn('flex flex-col gap-3 p-4', work.canAnswer && 'bg-warning/5')}>
      <WorkHead work={work} employees={employees} />
      {work.status === 'needs_you' ? (
        <WorkQuestion work={work} t={t} />
      ) : (
        <WorkOutcome work={work} t={t} />
      )}
    </li>
  );
};

/** The AI team and what it does for the member: what waits for them first, then the latest work. */
export const HomeAiWork = () => {
  const { t } = useTranslation(HOME_NS);
  const works = useGivenWorks();
  const { loading, employees } = useEmployees();
  const rows = works.data ?? [];

  if (!works.data || loading) return null;

  const needs = rows.filter(needsMember);
  const latest = rows.filter((work) => !needsMember(work));

  return (
    <div className="flex flex-col gap-4">
      {employees.length > 0 ? <HomeTeamStrip employees={employees} /> : <HomeTeamInvite />}
      {rows.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card title={t('work.needs')} count={needs.length} empty={t('work.needs-empty')}>
            {needs.map((work) => (
              <NeedsRow key={work.id} work={work} employees={employees} />
            ))}
          </Card>
          <Card title={t('work.latest')} count={latest.length} empty={t('work.latest-empty')}>
            {latest.map((work) => (
              <li key={work.id} className="px-4 py-3">
                <WorkHead work={work} employees={employees} />
              </li>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
};

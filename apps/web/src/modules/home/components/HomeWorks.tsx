import type { AssistantWorkGiven } from '@erxes/core-contract';
import { IconArrowUpRight, IconCircleCheck } from '@tabler/icons-react';
import { Button, cn, Empty, RelativeDateDisplay } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import { useCurrentWorks, useLatestWorks } from '~/modules/assistant/works/useGivenWorks';
import { WorkOutcome, WorkQuestion, WorkStatus } from '~/modules/assistant/works/WorkParts';
import { HOME_NS } from '../i18n';
import { needsMember } from '../needsMember';
import { type Employee, useEmployees } from '../useEmployees';
import {
  DashboardWidgetCard,
  DashboardWidgetEmptyState,
  DashboardWidgetListSkeleton,
} from './DashboardWidgetCard';

interface WorkProps {
  work: AssistantWorkGiven;
  employees: Employee[];
}

/** Who works on which record, and the way to it. */
const WorkHead = ({ work, employees }: WorkProps) => {
  const { t } = useTranslation(HOME_NS);
  const { t: workT } = useTranslation('common', { keyPrefix: 'assistant-work' });
  const employee = employees.find((row) => row.id === work.agentId);

  return (
    <div className="flex min-w-0 items-start gap-3 @sm:items-center">
      <AgentBloub appearance={employee?.look ?? agentAppearance()} size="sm" />
      {/* In a narrow tile the state goes under the names, which then have the width to show the time. */}
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 @sm:flex-row @sm:items-center @sm:gap-3">
        <div className="flex w-full min-w-0 flex-col @sm:flex-1">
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

const LatestRow = ({ work, employees }: WorkProps) => (
  <li className="px-4 py-3">
    <WorkHead work={work} employees={employees} />
  </li>
);

/** A tile of works given to AI employees, or what stands in for none. */
const WorksCard = ({
  title,
  counted = false,
  works,
  Row,
  empty,
}: {
  title: string;
  counted?: boolean;
  works: { data: AssistantWorkGiven[] | undefined; isPending: boolean; isError: boolean };
  Row: (props: WorkProps) => ReactNode;
  empty: ReactNode;
}) => {
  const { t } = useTranslation(HOME_NS);
  const { employees } = useEmployees();
  const rows = works.data ?? [];

  const renderContent = () => {
    if (works.isPending) return <DashboardWidgetListSkeleton />;

    if (works.isError) return <DashboardWidgetEmptyState>{t('error')}</DashboardWidgetEmptyState>;

    if (rows.length === 0) return empty;

    return (
      <ul className="flex flex-col divide-y">
        {rows.map((work) => (
          <Row key={work.id} work={work} employees={employees} />
        ))}
      </ul>
    );
  };

  return (
    <DashboardWidgetCard title={title} count={counted ? rows.length : 0} flush>
      {renderContent()}
    </DashboardWidgetCard>
  );
};

/** What AI employees wait for the member with: a question to answer, or work they could not finish. */
export const HomeNeedsYou = () => {
  const { t } = useTranslation(HOME_NS);
  const { data, isPending, isError } = useCurrentWorks();

  return (
    <WorksCard
      title={t('work.needs')}
      counted
      works={{ data: data?.filter(needsMember), isPending, isError }}
      Row={NeedsRow}
      empty={
        <Empty size="sm">
          <Empty.Header>
            <IconCircleCheck aria-hidden className="size-6 text-muted-foreground" stroke={1.5} />
            <Empty.Description>{t('work.needs-empty')}</Empty.Description>
          </Empty.Header>
        </Empty>
      }
    />
  );
};

/** The rest of what AI employees did for the member, the newest first. */
export const HomeLatestWork = () => {
  const { t } = useTranslation(HOME_NS);
  const works = useLatestWorks();

  return (
    <WorksCard
      title={t('work.latest')}
      works={works}
      Row={LatestRow}
      empty={<DashboardWidgetEmptyState>{t('work.latest-empty')}</DashboardWidgetEmptyState>}
    />
  );
};

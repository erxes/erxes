import type { AssistantWorkGiven } from '@erxes/core-contract';
import { IconCheck, IconCircleCheck } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useInboxWorks, useLatestWorks } from '~/modules/assistant/works/useGivenWorks';
import { HOME_NS } from '../i18n';
import { needsMember } from '../needsMember';
import { type Employee, useEmployees } from '../useEmployees';
import {
  DashboardWidgetCard,
  DashboardWidgetEmptyState,
  DashboardWidgetListSkeleton,
} from './DashboardWidgetCard';
import { InboxRow, WorkHead, type WorkProps } from './WorkRows';

const LatestRow = ({ work, employees }: WorkProps) => (
  <li className="px-4 py-3 transition-colors hover:bg-foreground/[0.025]">
    <WorkHead work={work} employees={employees} />
  </li>
);

/** Compact recent feed shown inside Needs you when nothing is waiting on the member. */
const RecentPulse = ({
  works,
  employees,
}: {
  works: AssistantWorkGiven[];
  employees: Employee[];
}) => {
  const { t } = useTranslation(HOME_NS);

  return (
    <div className="flex flex-col gap-2">
      <p className="px-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
        {t('work.recent-heading')}
      </p>
      <ul className="divide-y divide-foreground/[0.06] overflow-hidden rounded-xl border border-foreground/8 bg-foreground/[0.02] dark:bg-white/[0.02]">
        {works.slice(0, 3).map((work) => (
          <li key={work.id} className="px-3 py-2.5">
            <WorkHead work={work} employees={employees} />
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Calm all-clear status with the recent AI work under it. */
const AllClear = ({
  recent,
  employees,
}: {
  recent: AssistantWorkGiven[];
  employees: Employee[];
}) => {
  const { t } = useTranslation(HOME_NS);

  return (
    <div className="flex flex-1 flex-col gap-3.5 p-3.5">
      <div className="flex items-center gap-3 rounded-xl border border-success/25 bg-success/[0.07] px-3.5 py-2.5">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-success/15 text-success-text">
          <IconCheck aria-hidden className="size-4 check-draw" stroke={2.2} />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground">{t('work.needs-empty')}</p>
          <p className="text-2xs text-muted-foreground">{t('work.needs-explainer')}</p>
        </div>
      </div>
      {recent.length > 0 && <RecentPulse works={recent} employees={employees} />}
    </div>
  );
};

/** A tile of works given to AI employees, or what stands in for none. */
const WorksCard = ({
  title,
  counted = false,
  highlight = false,
  works,
  Row,
  empty,
}: {
  title: string;
  counted?: boolean;
  highlight?: boolean;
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
      <ul className="flex flex-col divide-y divide-foreground/[0.06]">
        {rows.map((work) => (
          <Row key={work.id} work={work} employees={employees} />
        ))}
      </ul>
    );
  };

  return (
    <DashboardWidgetCard
      title={title}
      count={counted ? rows.length : 0}
      highlight={highlight && rows.length > 0}
      flush
    >
      {renderContent()}
    </DashboardWidgetCard>
  );
};

/** What AI employees wait for the member with: a question to answer, or work they could not finish. */
export const HomeNeedsYou = () => {
  const { t } = useTranslation(HOME_NS);
  const { data, isPending, isError } = useInboxWorks();
  const latest = useLatestWorks();
  const { employees } = useEmployees();
  const recent = (latest.data ?? []).filter((work) => !needsMember(work));

  return (
    <WorksCard
      title={t('work.needs')}
      counted
      highlight
      works={{ data: data?.filter(needsMember), isPending, isError }}
      Row={InboxRow}
      empty={<AllClear recent={recent} employees={employees} />}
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
      empty={
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
          <IconCircleCheck aria-hidden className="size-6 text-muted-foreground" stroke={1.5} />
          <p className="max-w-xs text-xs text-muted-foreground">{t('work.latest-empty')}</p>
        </div>
      }
    />
  );
};

import { IconChevronRight, IconPlus } from '@tabler/icons-react';
import { Button, buttonVariants, cn, Empty } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AgentBloub } from '~/modules/assistant/AgentBloub';
import { useCan } from '~/modules/auth/session';
import { TEAM_STARTERS } from '~/modules/settings/agents/teamStarters';
import { HOME_NS } from '../i18n';
import { type Employee, useEmployees, useStateCaption } from '../useEmployees';
import {
  DashboardWidgetCard,
  DashboardWidgetEmptyState,
  DashboardWidgetListSkeleton,
} from './DashboardWidgetCard';

/** A list of rows in a narrow tile, cards in two or three columns in a wide one. */
const Roster = ({ employees }: { employees: Employee[] }) => {
  const captionOf = useStateCaption();

  return (
    <ul className="grid gap-0.5 @lg:grid-cols-2 @lg:gap-2 @lg:p-2 @3xl:grid-cols-3">
      {employees.map((employee) => {
        const caption = captionOf(employee);

        return (
          <li key={employee.id}>
            <Link
              to={employee.to}
              className="group flex items-center gap-3 rounded-lg border border-transparent p-2 transition-colors outline-none hover:bg-accent/60 focus-visible:shadow-focus @lg:border-border @lg:p-3"
            >
              <AgentBloub appearance={employee.look} size="md" dot={employee.dot} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{employee.name}</span>
                <span className={cn('truncate text-xs', caption.tone)}>{caption.text}</span>
              </span>
              <IconChevronRight
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground opacity-50 transition-opacity group-hover:opacity-100"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
};

/** No AI employee yet: three who could be, and the way to hire one. */
const Invite = ({ manages }: { manages: boolean }) => {
  const { t } = useTranslation(HOME_NS);

  return (
    <Empty size="sm">
      <Empty.Header>
        <Empty.Media>
          <div aria-hidden className="flex gap-3">
            {TEAM_STARTERS.slice(0, 3).map((starter) => (
              <AgentBloub key={starter.id} appearance={starter.look} size="lg" />
            ))}
          </div>
        </Empty.Media>
        <p className="text-sm font-medium">{manages ? t('work.build') : t('rail.no-ai')}</p>
      </Empty.Header>
      {manages && (
        <Button nativeButton={false} render={<Link to={paths.aiTeam.new} />}>
          <IconPlus />
          {t('rail.hire')}
        </Button>
      )}
    </Empty>
  );
};

/** The AI employees: each face says what it does now and opens its page. */
export const HomeAiTeam = () => {
  const { t } = useTranslation(HOME_NS);
  const manages = useCan()('assistant.manage');
  const { loading, failed, employees } = useEmployees();

  const renderContent = () => {
    if (failed) return <DashboardWidgetEmptyState>{t('error')}</DashboardWidgetEmptyState>;

    if (loading) return <DashboardWidgetListSkeleton />;

    return employees.length > 0 ? <Roster employees={employees} /> : <Invite manages={manages} />;
  };

  return (
    <DashboardWidgetCard
      title={t('rail.ai-team')}
      action={
        manages &&
        employees.length > 0 && (
          <Link
            to={paths.aiTeam.new}
            className={cn(buttonVariants({ size: 'sm', variant: 'ghost' }), '-mr-2')}
          >
            <IconPlus />
            {t('work.hire')}
          </Link>
        )
      }
    >
      {renderContent()}
    </DashboardWidgetCard>
  );
};

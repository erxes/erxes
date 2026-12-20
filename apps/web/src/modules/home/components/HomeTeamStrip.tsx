import { IconPlus } from '@tabler/icons-react';
import { Button, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AgentBloub } from '~/modules/assistant/AgentBloub';
import { useCan } from '~/modules/auth/session';
import { TEAM_STARTERS } from '~/modules/settings/agents/teamStarters';
import { HOME_NS } from '../i18n';
import { type Employee, useStateCaption } from '../useEmployees';

const TILE =
  'flex h-full items-center gap-3 rounded-xl outline-none transition-colors focus-visible:shadow-focus';

/** The AI team in a row: each face says what it does now and opens its chat. */
export const HomeTeamStrip = ({ employees }: { employees: Employee[] }) => {
  const { t } = useTranslation(HOME_NS);
  const captionOf = useStateCaption();
  const manages = useCan()('assistant.manage');

  return (
    <section aria-label={t('rail.ai-team')}>
      <ul className="styled-scroll -m-1 flex gap-3 overflow-x-auto p-1">
        {employees.map((employee) => {
          const caption = captionOf(employee);

          return (
            <li key={employee.id} className="w-52 shrink-0">
              <Link
                to={employee.to}
                className={cn(TILE, 'border bg-card p-3 shadow-xs hover:bg-muted/50')}
              >
                <AgentBloub appearance={employee.look} size="md" dot={employee.dot} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{employee.name}</span>
                  <span className={cn('truncate text-xs', caption.tone)}>{caption.text}</span>
                </span>
              </Link>
            </li>
          );
        })}
        {manages && (
          <li className="shrink-0">
            <Link
              to={paths.aiTeam.new}
              className={cn(
                TILE,
                'border border-dashed px-4 py-3 text-sm text-muted-foreground hover:bg-muted/50 hover:text-foreground',
              )}
            >
              <IconPlus aria-hidden className="size-4" />
              {t('work.hire')}
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
};

/** No AI employee yet: three who could be, and the way to hire one. */
export const HomeTeamInvite = () => {
  const { t } = useTranslation(HOME_NS);
  const manages = useCan()('assistant.manage');

  return (
    <section className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 shadow-xs">
      <div aria-hidden className="flex -space-x-3">
        {TEAM_STARTERS.slice(0, 3).map((starter) => (
          <AgentBloub
            key={starter.id}
            appearance={starter.look}
            size="lg"
            className="ring-2 ring-card"
          />
        ))}
      </div>
      <h2 className="min-w-0 flex-1 text-sm font-semibold">
        {manages ? t('work.build') : t('rail.no-ai')}
      </h2>
      {manages && (
        <Button nativeButton={false} render={<Link to={paths.aiTeam.new} />}>
          {t('rail.hire')}
        </Button>
      )}
    </section>
  );
};

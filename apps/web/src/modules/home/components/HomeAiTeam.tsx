import type { AssistantAppearance } from '@erxes/core-contract';
import {
  IconArrowUpRight,
  IconClockPlay,
  IconMessageCircle,
  IconPlus,
  IconSparkles,
} from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { AgentBloub } from '~/modules/assistant/AgentBloub';
import { COLORS } from '~/modules/assistant/bloub/colors';
import { useCan } from '~/modules/auth/session';
import { HOME_NS } from '../i18n';
import { type Employee, useEmployees, useStateCaption } from '../useEmployees';
import { DashboardWidgetEmptyState, DashboardWidgetListSkeleton } from './DashboardWidgetCard';

const SAMPLE_LOOKS: AssistantAppearance[] = [
  { body: 'squircle', color: 'blue', expression: 'attentive' },
  { body: 'capsule', color: 'amber', expression: 'excited' },
  { body: 'pebble', color: 'teal', expression: 'happy' },
];

const STATUS_PILLS = {
  needs: 'border-warning/35 bg-warning/12 text-warning-text',
  working: 'border-primary/35 bg-primary/14 text-primary-text',
  scheduled: 'border-success/30 bg-success/10 text-success-text',
  idle: 'border-foreground/10 bg-foreground/[0.04] text-muted-foreground',
} as const;

const EmployeeCard = ({ employee }: { employee: Employee }) => {
  const { t } = useTranslation(HOME_NS);
  const captionOf = useStateCaption();
  const caption = captionOf(employee);
  const tint = COLORS[employee.look.color];
  const pillClass = STATUS_PILLS[employee.dot ?? 'idle'];
  const firstRoutine = employee.routineNames[0];

  return (
    <li>
      <Link
        to={employee.to}
        style={{ '--agent-tint': tint }}
        className="home-employee-card group flex items-start gap-3 rounded-xl p-3 outline-none focus-visible:shadow-focus"
      >
        <span className="home-agent-medallion mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-foreground/8">
          <AgentBloub appearance={employee.look} size="md" dot={employee.dot} />
        </span>

        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-semibold text-foreground">{employee.name}</span>
            <span
              className={cn(
                'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-2xs leading-tight font-medium',
                pillClass,
              )}
            >
              {caption.text}
            </span>
          </span>

          <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {employee.brief ?? t('team.default-brief')}
          </span>

          <span className="mt-0.5 flex items-center justify-between gap-2 text-2xs text-muted-foreground">
            {firstRoutine ? (
              <span className="inline-flex min-w-0 items-center gap-1 truncate text-foreground/75">
                <IconClockPlay aria-hidden className="size-3 shrink-0 text-success-text" />
                <span className="truncate">
                  {employee.routineNames.length > 1
                    ? t('team.routine-more', {
                        name: firstRoutine,
                        more: employee.routineNames.length - 1,
                      })
                    : firstRoutine}
                </span>
              </span>
            ) : (
              <span className="inline-flex min-w-0 items-center gap-1 truncate">
                <IconMessageCircle aria-hidden className="size-3 shrink-0" />
                <span className="truncate">{t('team.ready-hint')}</span>
              </span>
            )}
            <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-primary-text opacity-0 transition-opacity duration-150 group-hover:opacity-100 motion-reduce:transition-none">
              <span>{t('team.open-chat')}</span>
              <IconArrowUpRight aria-hidden className="size-3" />
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
};

/** Compact specialist invite shown under small teams so managers see ready-made roles. */
const HireMoreStrip = () => {
  const { t } = useTranslation(HOME_NS);

  return (
    <Link
      to={paths.aiTeam.new}
      className="group mt-2 flex items-center gap-3 rounded-xl border border-dashed border-foreground/15 bg-foreground/[0.02] px-3 py-2.5 transition-colors outline-none hover:border-primary/40 hover:bg-primary/[0.05] focus-visible:shadow-focus dark:bg-white/[0.015]"
    >
      <div aria-hidden className="flex shrink-0 -space-x-2">
        {SAMPLE_LOOKS.map((look) => (
          <span
            key={look.body}
            className="inline-flex size-7 items-center justify-center rounded-full bg-background ring-2 ring-background dark:bg-card"
          >
            <AgentBloub appearance={look} size="xs" />
          </span>
        ))}
      </div>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-xs font-semibold text-foreground">
          {t('team.add-specialist')}
        </span>
        <span className="truncate text-2xs text-muted-foreground">
          {t('team.add-specialist-hint')}
        </span>
      </span>
      <IconArrowUpRight
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-text motion-reduce:transition-none"
      />
    </Link>
  );
};

/** No AI employee yet: preview of ready-made specialists and a one-click hire action. */
const Invite = ({ manages }: { manages: boolean }) => {
  const { t } = useTranslation(HOME_NS);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-3 py-5 text-center">
      <div aria-hidden className="flex items-center gap-2.5">
        {SAMPLE_LOOKS.map((look) => (
          <span
            key={look.body}
            className="flex size-12 items-center justify-center rounded-2xl border border-foreground/8 bg-foreground/[0.03] dark:bg-white/[0.03]"
          >
            <AgentBloub appearance={look} size="md" />
          </span>
        ))}
      </div>
      <div className="max-w-xs space-y-1">
        <p className="text-sm font-semibold text-foreground">
          {manages ? t('work.build') : t('rail.no-ai')}
        </p>
        {manages && (
          <p className="text-xs leading-relaxed text-muted-foreground">{t('team.empty-hint')}</p>
        )}
      </div>
      {manages && (
        <Link
          to={paths.aiTeam.new}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs transition-opacity outline-none hover:opacity-90 focus-visible:shadow-focus"
        >
          <IconPlus aria-hidden className="size-3.5" />
          <span>{t('rail.hire')}</span>
        </Link>
      )}
    </div>
  );
};

/** The AI employees: each card explains its job, active routines and opens its workspace. */
export const AiTeamCards = () => {
  const { t } = useTranslation(HOME_NS);
  const manages = useCan()('assistant.manage');
  const { loading, failed, employees } = useEmployees();

  if (failed) return <DashboardWidgetEmptyState>{t('error')}</DashboardWidgetEmptyState>;

  if (loading) return <DashboardWidgetListSkeleton />;

  if (employees.length === 0) return <Invite manages={manages} />;

  return (
    <div className="flex flex-col">
      <ul className="grid gap-2 @lg:grid-cols-2 @3xl:grid-cols-3">
        {employees.map((employee) => (
          <EmployeeCard key={employee.id} employee={employee} />
        ))}
      </ul>
      {manages && employees.length <= 2 && <HireMoreStrip />}
    </div>
  );
};

/** The AI team as a tile of Home. */
export const HomeAiTeam = () => {
  const { t } = useTranslation(HOME_NS);
  const manages = useCan()('assistant.manage');
  const { employees } = useEmployees();

  return (
    <section className="home-panel flex h-full min-w-0 flex-col overflow-hidden rounded-2xl">
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-foreground/[0.06] px-4">
        <div className="flex min-w-0 items-center gap-2">
          <IconSparkles aria-hidden className="size-4 shrink-0 text-primary-text" />
          <h2 className="truncate text-sm font-semibold tracking-tight text-foreground">
            {t('rail.ai-team')}
          </h2>
          {employees.length > 0 && (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-foreground/[0.06] px-1.5 py-0.5 text-2xs leading-none font-medium text-muted-foreground tabular-nums dark:bg-white/[0.08]">
              {employees.length}
            </span>
          )}
        </div>
        {manages && employees.length > 0 && (
          <Link
            to={paths.aiTeam.new}
            className="inline-flex items-center gap-1 rounded-full border border-foreground/12 bg-foreground/[0.03] px-2.5 py-1 text-xs font-medium text-foreground transition-colors outline-none hover:border-primary/35 hover:bg-primary/10 hover:text-primary-text focus-visible:shadow-focus dark:bg-white/[0.04]"
          >
            <IconPlus aria-hidden className="size-3.5" />
            <span>{t('work.hire')}</span>
          </Link>
        )}
      </header>
      <div className="styled-scroll @container flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
        <AiTeamCards />
      </div>
    </section>
  );
};

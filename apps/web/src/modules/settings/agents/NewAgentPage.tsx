import { AppBreadcrumb, PageContainer, PageHeader, ScrollArea, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { useKeyPlugins } from '../developer/keys/useKeyPlugins';
import { OwnJobCard, StarterCard } from './JobCard';
import { TEAM_STARTERS } from './teamStarters';
import { useHire } from './useHire';

const Jobs = () => {
  const { hire, pending } = useHire();

  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {TEAM_STARTERS.map((starter) => (
        <StarterCard key={starter.id} starter={starter} pending={pending} onHire={hire} />
      ))}
      <OwnJobCard pending={pending} onHire={hire} />
    </ul>
  );
};

/** Home › New AI employee, opened from the rail: a job, one click. Customer agents are Frontline's. */
export const NewAgentPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { loading } = useKeyPlugins();

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              { label: t('today', 'Today'), to: paths.home },
              { label: t('add', 'New AI employee'), to: paths.aiTeam.new },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
          <header className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {t('hire-title', 'Hire an AI employee')}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t('hire-text', 'Pick a job. One click and it is on the team.')}
            </p>
          </header>
          {loading ? <Spinner className="mx-auto my-12" /> : <Jobs />}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};

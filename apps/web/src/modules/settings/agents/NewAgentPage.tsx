import { AppBreadcrumb, PageContainer, PageHeader, ScrollArea } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { useInviteRoles } from '../roles/useRoles';
import { MemberRoleField } from '../team-members/invite/MemberRoleField';
import { OwnJobCard, StarterCard } from './JobCard';
import { TEAM_STARTERS } from './teamStarters';
import { useHire } from './useHire';

const Jobs = ({ role }: { role: string }) => {
  const { hire, pending } = useHire(role);
  const disabled = pending || !role;

  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {TEAM_STARTERS.map((starter) => (
        <StarterCard key={starter.id} starter={starter} pending={disabled} onHire={hire} />
      ))}
      <OwnJobCard pending={disabled} onHire={hire} />
    </ul>
  );
};

/** Home › New AI employee, opened from the rail: a job, one click. Customer agents are Frontline's. */
export const NewAgentPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { defaultRole } = useInviteRoles();
  const [picked, setPicked] = useState<string | null>(null);
  const role = picked ?? defaultRole;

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
              {t('hire-text', 'Choose a team role, then hire for a job.')}
            </p>
          </header>
          <div className="sm:max-w-sm">
            <MemberRoleField role={role} onChange={setPicked} />
          </div>
          <Jobs role={role} />
        </div>
      </ScrollArea>
    </PageContainer>
  );
};

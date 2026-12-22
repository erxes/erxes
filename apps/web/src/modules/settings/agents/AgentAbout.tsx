import { type Icon, IconEye, IconPencil, IconShieldCog } from '@tabler/icons-react';
import { Spinner } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import { useCan } from '~/modules/auth/session';
import { TeamMemberRoleSelect } from '../team-members/record/TeamMemberRoleSelect';
import { useTeamMember } from '../team-members/useTeamMembers';
import { draftOf, type Preset } from '../developer/keys/keyDraft';
import { useGiver, useKeyPlugins } from '../developer/keys/useKeyPlugins';
import type { SavedAgent } from './savedAgent';

/** How much it may do, as a member would say it. */
const CAN: Record<Preset, { key: string; label: string; icon: Icon }> = {
  read: { key: 'can-read', label: 'It only looks. It never changes anything.', icon: IconEye },
  write: { key: 'can-write', label: 'It looks and it changes records.', icon: IconPencil },
  custom: { key: 'can-custom', label: 'It does only what its access allows.', icon: IconShieldCog },
};

const Can = ({ agent }: { agent: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { loading } = useKeyPlugins();
  const { key, label, icon: CanIcon } = CAN[draftOf(agent.key, useGiver()).preset];

  if (loading) return <Spinner />;

  return (
    <p className="flex items-start gap-2 text-sm">
      <CanIcon aria-hidden className="mt-0.5 size-4 flex-none text-muted-foreground" />
      {t(key, label)}
    </p>
  );
};

const TeamAccess = ({ userId }: { userId: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const can = useCan();
  const member = useTeamMember(can('team.view') ? userId : null);

  return (
    <div className="flex flex-col items-start gap-1">
      {member.data && <TeamMemberRoleSelect panel user={member.data} />}
      <p className="text-sm text-muted-foreground">
        {t(
          'team-limits',
          'The team role, the requester’s permissions and the API key all limit what this employee can do.',
        )}
      </p>
    </div>
  );
};

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1.5 border-t pt-5">
    <h2 className="text-xs font-medium text-muted-foreground">{label}</h2>
    {children}
  </div>
);

/** Team profiles use the role picker from the member record. */
export const AgentAbout = ({ saved }: { saved: SavedAgent }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });

  return (
    <section className="flex flex-col gap-5 rounded-xl border bg-background p-6">
      <div className="flex min-w-0 items-center gap-4">
        <AgentBloub appearance={agentAppearance(saved)} size="lg" />
        <div className="flex min-w-0 flex-col">
          <h1 className="truncate text-lg font-semibold">{saved.name}</h1>
          <p className="text-sm text-muted-foreground">
            {saved.inTeam
              ? t('summary-role', 'Works for the whole team')
              : t('mode-customers', 'Customer agent')}
          </p>
        </div>
      </div>
      <Fact label={t('its-job', 'What it does')}>
        <p className="text-sm whitespace-pre-wrap">{saved.instructions}</p>
      </Fact>
      {saved.inTeam && saved.userId ? (
        <Fact label={t('team-role', 'Team role')}>
          <TeamAccess userId={saved.userId} />
        </Fact>
      ) : (
        <Fact label={t('tab-access', 'Access')}>
          <Can agent={saved} />
        </Fact>
      )}
    </section>
  );
};

import { messageOf } from '@erxes/core-contract/client';
import { Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useCan } from '~/modules/auth/session';
import { draftOf, type Preset } from '../developer/keys/keyDraft';
import { useGiver, useKeyPlugins } from '../developer/keys/useKeyPlugins';
import { TeamMemberRoleSelect } from '../team-members/record/TeamMemberRoleSelect';
import { useTeamMember } from '../team-members/useTeamMembers';
import type { SavedAgent } from './savedAgent';
import { SettingRow } from './SettingRow';

/** How much it may do, as a member would say it. */
const CAN: Record<Preset, { key: string; label: string }> = {
  read: { key: 'can-read', label: 'It only looks. It never changes anything.' },
  write: { key: 'can-write', label: 'It looks and it changes records.' },
  custom: { key: 'can-custom', label: 'It does only what its access allows.' },
};

export const CustomerAccessRow = ({ apiKey }: { apiKey: NonNullable<SavedAgent['key']> }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { loading } = useKeyPlugins();
  const { key, label } = CAN[draftOf(apiKey, useGiver()).preset];

  return (
    <SettingRow
      label={t('customer-access', 'Customer access')}
      text={loading ? <Spinner size="sm" /> : t(key, label)}
    />
  );
};

/** Its team role, picked as on the member's own record. */
export const AgentRoleRow = ({ userId }: { userId: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const can = useCan();
  const member = useTeamMember(can('team.view') ? userId : null);

  return (
    <SettingRow
      label={t('team-role', 'Team role')}
      text={t(
        'team-limits',
        'Both the requester’s role and the employee’s role must allow the task.',
      )}
      note={
        member.isError && (
          <p role="alert" className="text-xs text-destructive-text">
            {messageOf(member.error)}
          </p>
        )
      }
    >
      {member.data && (
        <div className="-me-2">
          <TeamMemberRoleSelect panel user={member.data} />
        </div>
      )}
    </SettingRow>
  );
};

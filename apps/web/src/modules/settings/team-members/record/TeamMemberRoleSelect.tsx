import type { User, RoleKey } from '@erxes/core-contract';
import { IconRobot } from '@tabler/icons-react';
import {
  BotBadge,
  EntityPicker,
  PanelFieldTrigger,
  PopoverScoped,
  RecordTableInlineCell,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { useTeamAgent } from '../../agents/useTeamAgent';
import { TEAM_MEMBERS_HOTKEY_SCOPE } from '../constants';
import { useRoles } from '../../roles/useRoles';
import { useMemberPermissions, useTeamMemberEdit } from '../useTeamMembers';

const AiEmployeeValue = ({ userId, panel }: { userId: string; panel: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const agent = useTeamAgent(userId);

  const label = (
    <span className="flex items-center gap-1 font-medium">
      <IconRobot aria-hidden className="size-3.5 text-info" />
      {t('ai-employee', 'AI employee')}
    </span>
  );

  const value = agent ? (
    <Link
      to={paths.settings.agentOf(agent.id)}
      className="hover:underline"
      onClick={(event) => event.stopPropagation()}
    >
      {label}
    </Link>
  ) : (
    label
  );

  return panel ? (
    <span className="flex h-8 items-center px-2 text-sm">{value}</span>
  ) : (
    <RecordTableInlineCell>{value}</RecordTableInlineCell>
  );
};

/**
 * The member's role, picked in place: owners pick any role, admins admin or member. `panel`
 * draws it as a row of the member's side panel, else as a table cell.
 */
export const TeamMemberRoleSelect = ({ user, panel = false }: { user: User; panel?: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const [open, setOpen] = useState(false);
  const edit = useTeamMemberEdit();
  const permissions = useMemberPermissions(user);
  const { roles, roleName } = useRoles();
  const value = <span className="font-medium">{roleName(user.role)}</span>;

  if (user.kind === 'agent') return <AiEmployeeValue userId={user.id} panel={panel} />;

  if (user.plugin) {
    const badge = <BotBadge plugin={user.plugin} />;

    return panel ? (
      <span className="flex h-8 items-center px-2">{badge}</span>
    ) : (
      <RecordTableInlineCell>{badge}</RecordTableInlineCell>
    );
  }

  if (!permissions?.canChangeRole) {
    return panel ? (
      <span className="flex h-8 items-center px-2 text-sm">{value}</span>
    ) : (
      <RecordTableInlineCell>{value}</RecordTableInlineCell>
    );
  }

  const handleRoleChange = (role: RoleKey) => {
    if (role === user.role) return setOpen(false);

    edit.mutate({ id: user.id, role }, { onSuccess: () => setOpen(false) });
  };

  return (
    <PopoverScoped
      scope={`${TEAM_MEMBERS_HOTKEY_SCOPE}.${user.id}.role`}
      open={open}
      onOpenChange={setOpen}
    >
      {panel ? (
        <PanelFieldTrigger>{value}</PanelFieldTrigger>
      ) : (
        <RecordTableInlineCell.Trigger>{value}</RecordTableInlineCell.Trigger>
      )}
      <RecordTableInlineCell.Content>
        <EntityPicker
          items={roles.filter((role) => role.key !== 'owner' || permissions.canGrantOwner)}
          itemKey={(role) => ({ id: role.key, label: role.name })}
          keepOrder
          value={[user.role]}
          onValueChange={([role = user.role]) => handleRoleChange(role)}
          searchPlaceholder={t('search-role')}
        />
      </RecordTableInlineCell.Content>
    </PopoverScoped>
  );
};

import type { User, RoleKey } from '@erxes/core-contract';
import { IconChevronDown } from '@tabler/icons-react';
import {
  BotBadge,
  EntityPicker,
  PanelFieldTrigger,
  PopoverScoped,
  RecordTableInlineCell,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TEAM_MEMBERS_HOTKEY_SCOPE } from '../constants';
import { useRoleAccess } from '../../roles/useRoles';
import { useMemberPermissions, useTeamMemberEdit } from '../useTeamMembers';

export const TeamMemberRoleSelect = ({ user, panel = false }: { user: User; panel?: boolean }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const [open, setOpen] = useState(false);
  const edit = useTeamMemberEdit();
  const permissions = useMemberPermissions(user);
  const { assignable, manageable, roleName } = useRoleAccess();
  const value = <span className="truncate font-medium">{roleName(user.role)}</span>;

  if (user.plugin) {
    const badge = <BotBadge plugin={user.plugin} />;

    return panel ? (
      <span className="flex h-8 items-center px-2">{badge}</span>
    ) : (
      <RecordTableInlineCell>{badge}</RecordTableInlineCell>
    );
  }

  const choices = assignable.filter((role) => role.key !== 'owner' || permissions?.canGrantOwner);

  if (
    !permissions?.canChangeRole ||
    !manageable(user.role) ||
    !choices.some((role) => role.key !== user.role)
  ) {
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
        <PanelFieldTrigger>
          {value}
          <IconChevronDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </PanelFieldTrigger>
      ) : (
        <RecordTableInlineCell.Trigger>{value}</RecordTableInlineCell.Trigger>
      )}
      <RecordTableInlineCell.Content>
        <EntityPicker
          items={choices}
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

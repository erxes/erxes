import type { User } from '@erxes/core-contract';
import { IconEdit, IconMailForward, IconToggleLeft, IconToggleRight } from '@tabler/icons-react';
import type { RecordTableColumnDef } from 'erxes-ui';
import { Combobox, Command, MEMBER_CONTENT_TYPE, Popover, RecordTable } from 'erxes-ui';
import { useOpenPanelRecord } from '~/modules/side-panel/useSidePanel';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMemberPermissions, useResendInvitation, useTeamMemberDisable } from '../useTeamMembers';

/** A row's menu: edit, send the invitation again, and deactivate or activate. */
const TeamMemberMoreColumnCell = ({ user }: { user: User }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const [menuOpen, setMenuOpen] = useState(false);
  const openRecord = useOpenPanelRecord();
  const permissions = useMemberPermissions(user);
  const resend = useResendInvitation();
  const toggle = useTeamMemberDisable();
  const isActive = user.status !== 'disabled';

  const select = (action: () => void) => () => {
    action();
    setMenuOpen(false);
  };

  if (!permissions?.canEdit && !permissions?.canToggle && !permissions?.canResendInvitation) {
    return null;
  }

  return (
    <Popover open={menuOpen} onOpenChange={setMenuOpen}>
      <Popover.Trigger render={<RecordTable.MoreButton className="w-full h-full" />} />
      <Combobox.Content>
        <Command shouldFilter={false}>
          <Command.List>
            {permissions.canEdit && (
              <Command.Item
                value="edit"
                onSelect={select(() =>
                  openRecord({ contentType: MEMBER_CONTENT_TYPE, contentId: user.id }),
                )}
              >
                <IconEdit /> {t('edit')}
              </Command.Item>
            )}
            {permissions.canResendInvitation && (
              <Command.Item value="resend" onSelect={select(() => resend.mutate({ id: user.id }))}>
                <IconMailForward /> {t('resend-invite')}
              </Command.Item>
            )}
            {permissions.canToggle && (
              <Command.Item
                value="toggle-status"
                variant={isActive ? 'destructive' : 'default'}
                onSelect={select(() => toggle.mutate({ id: user.id, disabled: isActive }))}
              >
                {isActive ? <IconToggleLeft /> : <IconToggleRight />}
                {isActive ? t('deactivate') : t('activate')}
              </Command.Item>
            )}
          </Command.List>
        </Command>
      </Combobox.Content>
    </Popover>
  );
};

export const teamMemberMoreColumn: RecordTableColumnDef<User> = {
  id: 'more',
  header: () => <RecordTable.ColumnSelector />,
  cell: ({ row }) => <TeamMemberMoreColumnCell user={row.original} />,
  size: 33,
};

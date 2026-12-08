import type { User } from '@erxes/core-contract';
import { IconMailForward, IconRepeat, IconToggleLeft, IconToggleRight } from '@tabler/icons-react';
import {
  Button,
  Command,
  CommandBar,
  Popover,
  RecordTable,
  Separator,
  Spinner,
  useConfirm,
  useToast,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelectedRows } from '~/components/useSelectedRows';
import { messageOf } from '@erxes/core-contract/client';
import { useCan, useSession } from '~/modules/auth/session';
import { permissionsFor, useResendInvitations, useTeamMembersSetDisabled } from '../useTeamMembers';

type TBulkActionProps = { teamMembers: User[]; onCompleted: () => void };

/** Those selected that the signed-in member may act on, by `permissionsFor`. */
const useAllowed = (teamMembers: User[]) => {
  const { user: me } = useSession();
  const can = useCan();

  return (allowed: (permissions: ReturnType<typeof permissionsFor>, user: User) => boolean) =>
    teamMembers
      .filter((teamMember) => allowed(permissionsFor(me, teamMember, can), teamMember))
      .map((teamMember) => teamMember.id);
};

/**
 * Deactivates the selected members, or activates the deactivated ones again; skips yourself,
 * those already so, and owners you cannot manage. Deactivating asks first.
 */
const TeamMemberSetDisabled = ({
  teamMembers,
  onCompleted,
  disabled,
}: TBulkActionProps & { disabled: boolean }) => {
  const { confirm } = useConfirm();
  const { mutate, isPending } = useTeamMembersSetDisabled();
  const { table } = RecordTable.useRecordTable();
  const { toast } = useToast();
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });

  const ids = useAllowed(teamMembers)(
    (permissions, user) => permissions.canToggle && (user.status === 'disabled') !== disabled,
  );

  // Activating is offered only when a deactivated member is selected.
  if (!disabled && ids.length === 0) return null;

  const run = () =>
    mutate(
      { ids, disabled },
      {
        onSuccess: (count) => {
          table.setRowSelection({});
          onCompleted();
          toast({
            title: t('success'),
            variant: 'success',
            description: disabled
              ? t('team-members-deactivated', { count })
              : t('team-members-activated', { count }),
          });
        },
        onError: (error) =>
          toast({ title: t('error'), description: messageOf(error), variant: 'destructive' }),
      },
    );

  return (
    <Command.Item
      value={disabled ? 'deactivate' : 'activate'}
      disabled={isPending || ids.length === 0}
      onSelect={() =>
        disabled
          ? void confirm({
              message: t('confirm-deactivate-team-members', { count: ids.length }),
            }).then(run)
          : run()
      }
    >
      {isPending ? <Spinner size="sm" /> : disabled ? <IconToggleLeft /> : <IconToggleRight />}
      {disabled ? t('deactivate') : t('activate')}
    </Command.Item>
  );
};

/** Sends the invitation again to those selected who haven't accepted it; hidden when none. */
const TeamMemberResendInvitations = ({ teamMembers, onCompleted }: TBulkActionProps) => {
  const { mutate, isPending } = useResendInvitations();
  const { toast } = useToast();
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });

  const ids = useAllowed(teamMembers)((permissions) => permissions.canResendInvitation);

  if (ids.length === 0) return null;

  return (
    <Command.Item
      value="resend-invitation"
      disabled={isPending}
      onSelect={() =>
        mutate(ids, {
          onSuccess: ({ sent, failed }) => {
            onCompleted();

            if (sent)
              toast({ variant: 'success', title: t('invitations-resent', { count: sent }) });

            if (failed) {
              toast({
                variant: 'destructive',
                title: t('failed-to-resend-invitations', { count: failed }),
              });
            }
          },
        })
      }
    >
      {isPending ? <Spinner size="sm" /> : <IconMailForward />}
      {t('resend-invite')}
    </Command.Item>
  );
};

export const TeamMemberCommandBar = ({ rows }: { rows: User[] }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const [open, setOpen] = useState(false);
  const can = useCan();
  const teamMembers = useSelectedRows(rows);
  const onCompleted = () => setOpen(false);
  const hasActions = can('team.manage') || can('team.invite');

  return (
    <CommandBar open={teamMembers.length > 0}>
      <CommandBar.Bar>
        <CommandBar.Value>{t('selected', { selectedCount: teamMembers.length })}</CommandBar.Value>
        {hasActions && <Separator.Inline />}
        {hasActions && (
          <Popover open={open} onOpenChange={setOpen}>
            <Popover.Trigger render={<Button variant="secondary" />}>
              <IconRepeat />
              {t('actions')}
            </Popover.Trigger>
            <Popover.Content
              variant="flush"
              className="min-w-70"
              align="end"
              side="top"
              sideOffset={10}
            >
              <Command>
                <Command.Input />
                <Command.List>
                  <Command.Group>
                    <TeamMemberResendInvitations
                      teamMembers={teamMembers}
                      onCompleted={onCompleted}
                    />
                    <TeamMemberSetDisabled
                      teamMembers={teamMembers}
                      onCompleted={onCompleted}
                      disabled={false}
                    />
                    {can('team.manage') && (
                      <TeamMemberSetDisabled
                        teamMembers={teamMembers}
                        onCompleted={onCompleted}
                        disabled
                      />
                    )}
                  </Command.Group>
                </Command.List>
              </Command>
            </Popover.Content>
          </Popover>
        )}
      </CommandBar.Bar>
    </CommandBar>
  );
};

import type { User } from '@erxes/core-contract';
import { IconHistory, IconMessage, IconUserCircle, IconUsers } from '@tabler/icons-react';
import { AppBreadcrumb, Badge, Button, IconTip, memberName } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { AvatarEditor } from '~/components/AvatarEditor';
import { paths } from '~/lib/paths';
import { useSession } from '~/modules/auth/session';
import { useMessageMember } from '~/modules/chat/useMessageMember';
import { RecordFrame, RecordFrameLoading } from '~/modules/side-panel/RecordFrame';
import { ACTIVITY_TAB } from '~/modules/side-panel/RecordSidePanelTabs';
import type { IRecordViewProps } from '~/modules/side-panel/recordView';
import { SidePanelFailed } from '~/modules/side-panel/SidePanelEmpty';
import { useRoleAccess } from '../../roles/useRoles';
import { MemberAvatar } from '../record/TeamMemberColumns';
import { useMemberPermissions, useTeamMember, useTeamMemberEdit } from '../useTeamMembers';
import { MemberActivity } from './MemberActivity';
import { MemberPanelActions } from './MemberPanelActions';
import { MemberPanelDetail, MemberPanelName } from './MemberPanelDetail';

/** The member page's way back: the team members list. */
const MemberBreadcrumb = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });

  return (
    // Room for the app sidebar's expand button while the sidebar is collapsed.
    <div className="min-w-0 navigation-collapsed:pl-10">
      <AppBreadcrumb
        items={[
          {
            label: t('team-members', 'Team members'),
            to: paths.settings.teamMembers,
            icon: IconUsers,
          },
        ]}
      />
    </div>
  );
};

/** The member's name and picture; editable by whoever may edit the member. */
const useMemberHeading = (user: User) => {
  const permissions = useMemberPermissions(user);
  const edit = useTeamMemberEdit();

  if (!permissions?.canEdit) {
    return {
      title: memberName(user),
      avatar: <MemberAvatar user={user} className="size-9 flex-none" />,
    };
  }

  return {
    title: <MemberPanelName user={user} />,
    avatar: (
      <AvatarEditor
        src={user.avatarUrl}
        name={memberName(user)}
        size="xl"
        className="size-9"
        onSave={(avatarUrl) => edit.mutateAsync({ id: user.id, avatarUrl })}
      />
    ),
  };
};

/** Under the name: the role, and why the member can't be reached here when they can't. */
const MemberSubtitle = ({ user }: { user: User }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const { roleName } = useRoleAccess();

  return (
    <>
      <span className="text-muted-foreground">{roleName(user.role)}</span>
      {user.status === 'disabled' && (
        <Badge variant="secondary">{t('deactivated', 'Deactivated')}</Badge>
      )}
      {user.status === 'invited' && <Badge variant="destructive">{t('not-verified')}</Badge>}
    </>
  );
};

/** Message them, then the dots menu. */
const MemberActions = ({ user }: { user: User }) => {
  const { t } = useTranslation('common', { keyPrefix: 'member-card' });
  const { user: me } = useSession();
  const message = useMessageMember();
  const label = t('message', 'Message');

  return (
    <>
      {user.id !== me.id && user.status !== 'disabled' && (
        <IconTip label={label}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={label}
            disabled={message.isPending}
            onClick={() => message.mutate(user.id)}
          >
            <IconMessage />
          </Button>
        </IconTip>
      )}
      <MemberPanelActions user={user} />
    </>
  );
};

/** A loaded member. */
const MemberView = ({ user, ...navigation }: Omit<IRecordViewProps, 'record'> & { user: User }) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });

  return (
    <RecordFrame
      {...navigation}
      {...useMemberHeading(user)}
      contentType="core:user"
      icon={IconUserCircle}
      breadcrumb={<MemberBreadcrumb />}
      subtitle={<MemberSubtitle user={user} />}
      actions={<MemberActions user={user} />}
      detail={<MemberPanelDetail user={user} />}
      tabs={[
        {
          value: ACTIVITY_TAB,
          label: t('activity', 'Activity'),
          icon: IconHistory,
          content: <MemberActivity memberId={user.id} />,
        },
      ]}
    />
  );
};

/** A team member in core's side panel (`core:user`), or on their own page. */
export const MemberDetail = ({ record, ...navigation }: IRecordViewProps) => {
  const { data: user, error, isPending } = useTeamMember(record.contentId);

  if (user) return <MemberView user={user} {...navigation} />;

  if (isPending) {
    return (
      <RecordFrameLoading
        {...navigation}
        contentType="core:user"
        icon={IconUserCircle}
        breadcrumb={<MemberBreadcrumb />}
        round
      />
    );
  }

  return <SidePanelFailed error={error} {...navigation} />;
};

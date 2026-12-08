import { IconLayoutList, IconUserOff } from '@tabler/icons-react';
import { ListFilter, PageContainer, PageHeader, TabButton, ViewBar } from 'erxes-ui';
import { memberQueries } from '@erxes/core-contract/client';
import { useTranslation } from 'react-i18next';
import { useMemberFilterFields } from './header/useMemberFilterFields';
import { TeamMemberSettingsBreadcrumb } from './header/TeamMemberSettingsBreadcrumb';
import { TeamMemberTopbar } from './header/TeamMemberTopbar';
import { TEAM_MEMBER_LIST } from './constants';
import { TeamMemberTable } from './TeamMemberTable';
import { useDeactivatedTab, useTeamMembers } from './useTeamMembers';

/** The list's filter, on the right of its bar as on customers, with how many members match. */
const TeamMemberFilter = () => {
  const { totalCount } = useTeamMembers();

  return (
    <ListFilter
      id={TEAM_MEMBER_LIST}
      fields={useMemberFilterFields()}
      members={memberQueries}
      totalCount={totalCount}
    />
  );
};

/** The list's tabs: those on the team, and those deactivated (to activate again). */
const TeamMemberTabs = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const [deactivated, setDeactivated] = useDeactivatedTab();

  return (
    <>
      <TabButton
        type="button"
        active={!deactivated}
        aria-current={deactivated ? undefined : 'page'}
        onClick={() => void setDeactivated(null)}
      >
        <IconLayoutList />
        {t('all-team-members', 'All team members')}
      </TabButton>
      <TabButton
        type="button"
        active={deactivated}
        aria-current={deactivated ? 'page' : undefined}
        onClick={() => void setDeactivated(true)}
      >
        <IconUserOff />
        {t('deactivated', 'Deactivated')}
      </TabButton>
    </>
  );
};

/**
 * Settings › Team members, as core's customers list draws itself: the breadcrumb and the actions,
 * then one bar with the list's tabs on the left and its filter on the right. A member opens in
 * core's side panel.
 */
export const TeamMembersPage = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <TeamMemberSettingsBreadcrumb />
        </PageHeader.Start>
        <PageHeader.End>
          <TeamMemberTopbar />
        </PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-team-members', 'All team members')} tabs={<TeamMemberTabs />}>
        <TeamMemberFilter />
      </ViewBar>
      <TeamMemberTable />
    </PageContainer>
  );
};

import { paths } from '~/lib/paths';
import { Badge, isAiMember, memberName } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import { useSession } from '~/modules/auth/session';
import { useHomeTeamMembers } from '../hooks';
import { HOME_NS } from '../i18n';
import { HomeRecordList } from './HomeRecordList';
import { useTeamAgents } from '~/modules/settings/agents/useTeamAgent';
import { useRoles } from '~/modules/settings/roles/useRoles';

/** Team members with their role; invited and disabled ones are marked. */
export const HomeTeamMembers = () => {
  const { roleName } = useRoles();
  const teamAgent = useTeamAgents();
  const { t } = useTranslation(HOME_NS);
  const { user: me } = useSession();
  const { data, isPending, isError } = useHomeTeamMembers();
  const members = data?.data ?? [];

  return (
    <HomeRecordList
      title={t('widgets.team-members')}
      viewAllTo={paths.settings.teamMembers}
      emptyLabel={t('empty.team')}
      loading={isPending}
      error={isError}
      // Alone in the organization, the list would only show the user
      rows={(members.length === 1 && members[0]?.id === me.id ? [] : members).map((member) => {
        const ai = isAiMember(member);
        const agent = ai ? teamAgent(member.id) : undefined;

        return {
          id: member.id,
          name: memberName(member),
          avatarUrl: member.avatarUrl,
          avatar: ai ? <AgentBloub appearance={agentAppearance(agent)} size="sm" /> : undefined,
          detail: member.fullName ? member.email : null,
          meta:
            member.status === 'active' ? (
              ai ? (
                t('ai-employee')
              ) : (
                roleName(member.role)
              )
            ) : (
              <Badge variant={member.status === 'disabled' ? 'destructive' : 'secondary'}>
                {t(`status.${member.status}`)}
              </Badge>
            ),
          to: agent ? paths.aiTeam.of(agent.id) : paths.settings.teamMembers,
        };
      })}
    />
  );
};

import { memberName } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { agentAppearance } from '~/modules/assistant/AgentBloub';
import { type EmployeeState, useEmployeeState } from '~/modules/assistant/works/useEmployeeState';
import { useAgents } from '~/modules/settings/agents/useTeamAgent';
import { useAiTeam } from './hooks';
import { HOME_NS } from './i18n';

/** The AI employees of the team, each with its face, its page and what it does now. */
export const useEmployees = () => {
  const { data: team, isPending, isError } = useAiTeam();
  const agents = useAgents().data;
  const stateOf = useEmployeeState();

  const employees = (team ?? []).map((member) => {
    const agent = agents?.find((row) => row.userId === member.id);

    return {
      id: member.id,
      agentId: agent?.id,
      name: memberName(member),
      look: agentAppearance(agent),
      // Its own page for who may open one; the team list for the rest.
      to: agent ? paths.aiTeam.of(agent.id) : paths.settings.teamMembers,
      ...stateOf(member.id),
    };
  });

  return { loading: isPending, failed: isError, employees };
};

export type Employee = ReturnType<typeof useEmployees>['employees'][number];

const TONES = { needs: 'text-warning-text', working: 'text-primary-text' } as const;

/** What an AI employee does now, in a word or two, and the color that says how pressing it is. */
export const useStateCaption = () => {
  const { t } = useTranslation(HOME_NS);

  return ({ dot, routines }: EmployeeState) => {
    if (dot === 'needs' || dot === 'working') return { text: t(`rail.${dot}`), tone: TONES[dot] };

    return {
      text: routines > 0 ? t('rail.routines', { count: routines }) : t('rail.ready'),
      tone: 'text-muted-foreground',
    };
  };
};

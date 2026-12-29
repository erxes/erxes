import { memberName } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { paths } from '~/lib/paths';
import { agentAppearance } from '~/modules/assistant/AgentBloub';
import { type EmployeeState, useEmployeeState } from '~/modules/assistant/works/useEmployeeState';
import { useCan } from '~/modules/auth/session';
import { useAgents } from '~/modules/settings/agents/useTeamAgent';
import { useAiMembers } from './hooks';
import { HOME_NS } from './i18n';

/** First clean plain-text line of an agent's instructions so teammates can scan its role quickly. */
const briefOf = (instructions: string | null | undefined) => {
  const cleaned = instructions
    ?.replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned || null;
};

/** The AI employees of the team as this member may read them: with their pages, or by name only. */
const useRoster = () => {
  const can = useCan();
  const chats = can('assistant.chat');
  const agents = useAgents();
  const members = useAiMembers(!chats && can('team.view'));

  if (chats) {
    const employees = (agents.data ?? []).flatMap((agent) =>
      agent.inTeam && agent.userId
        ? [
            {
              id: agent.userId,
              agentId: agent.id,
              name: agent.name,
              brief: briefOf(agent.instructions),
              look: agentAppearance(agent),
              to: paths.aiTeam.of(agent.id),
            },
          ]
        : [],
    );

    return { query: agents, employees };
  }

  const employees = (members.data ?? []).map((member) => ({
    id: member.id,
    agentId: null,
    name: memberName(member),
    brief: null,
    look: agentAppearance(),
    to: paths.settings.teamMembers,
  }));

  return { query: members, employees };
};

/** The AI employees of the team, each with its face, its page and what it does now. */
export const useEmployees = () => {
  const { query, employees } = useRoster();
  const stateOf = useEmployeeState();

  return {
    // Not `isPending`: a member who may read neither list waits for nothing.
    loading: query.isLoading,
    failed: query.isError,
    employees: employees.map((employee) => ({ ...employee, ...stateOf(employee.id) })),
  };
};

export type Employee = ReturnType<typeof useEmployees>['employees'][number];

const TONES = { needs: 'text-warning-text', working: 'text-primary-text' } as const;

/** What an AI employee does now, in a word or two, and the color that says how pressing it is. */
export const useStateCaption = () => {
  const { t } = useTranslation(HOME_NS);

  return ({ dot, routines }: Pick<EmployeeState, 'dot' | 'routines'>) => {
    if (dot === 'needs' || dot === 'working') return { text: t(`rail.${dot}`), tone: TONES[dot] };

    return {
      text: routines > 0 ? t('rail.routines', { count: routines }) : t('rail.ready'),
      tone: 'text-muted-foreground',
    };
  };
};

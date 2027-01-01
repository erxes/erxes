import { orpc } from '@erxes/core-contract/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { memberName } from 'erxes-ui';
import { forwardPaging, useEveryPage } from '~/lib/cursorList';
import { paths } from '~/lib/paths';
import { agentAppearance } from '~/modules/assistant/AgentBloub';
import { useCan } from '~/modules/auth/session';
import { useAgents } from './useTeamAgent';

/** Every AI employee as a member of the team, for who sees the team but may chat with no agent. */
const useAiMembers = (enabled: boolean) =>
  useEveryPage(
    useInfiniteQuery(
      orpc.users.list.infiniteOptions({
        ...forwardPaging(100, { keepPages: true }),
        input: (page) => ({ ...page, status: 'active', kind: 'agent' }),
        select: ({ pages }) => pages.flatMap((page) => page.data),
        staleTime: 30_000,
        enabled,
      }),
    ),
  );

/** First clean plain-text line of an agent's instructions so teammates can scan its role quickly. */
const briefOf = (instructions: string | null | undefined) => {
  const cleaned = instructions
    ?.replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned || null;
};

/** The AI employees of the team as this member may read them: with their pages, or by name only. */
export const useRoster = () => {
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

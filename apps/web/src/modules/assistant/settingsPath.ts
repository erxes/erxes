import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { paths } from '~/lib/paths';
import { useCan } from '~/modules/auth/session';

export const useAssistantSettingsPath = () =>
  useCan()('assistant.manage') ? paths.settings.assistantModel : paths.settings.assistantLook;

export const useMemoryPath = (actsAs: string | null) => {
  const manages = useCan()('assistant.manage');

  const agents = useQuery({
    ...orpc.agents.list.queryOptions(),
    enabled: actsAs !== null && manages,
  });

  const agent = agents.data?.data.find((row) => row.userId === actsAs);

  return agent ? paths.settings.agentTab(agent.id, 'memory') : paths.settings.assistantMemory;
};

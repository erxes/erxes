import { ScrollArea, Spinner } from 'erxes-ui';
import { QueryFailed } from '~/components/QueryState';
import {
  AgentMemoryManager,
  AssistantMemoryManager,
} from '~/modules/settings/agentMind/MemoryManagers';
import { useAgents } from '~/modules/settings/agents/useTeamAgent';
import { AllowedChanges } from '../changes/AllowedChanges';
import { useChatEmployee } from '../sharedChat';

/** What the agent the chat is with remembers, to add to, correct or make it forget. */
export const MemoryPanel = ({ actsAs }: { actsAs: string | undefined }) => {
  const agents = useAgents();
  const employee = useChatEmployee(actsAs);

  return (
    <ScrollArea className="min-h-0 flex-1" fitWidth>
      <div className="p-4">
        {!actsAs && <AssistantMemoryManager />}
        {actsAs && agents.isPending && <Spinner className="mx-auto my-6" />}
        {actsAs && agents.isError && <QueryFailed error={agents.error} retry={agents.refetch} />}
        {employee && <AgentMemoryManager agent={employee} />}
        <AllowedChanges agentId={actsAs} />
      </div>
    </ScrollArea>
  );
};

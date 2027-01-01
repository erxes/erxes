import { ScrollArea, Spinner } from 'erxes-ui';
import {
  AgentMemoryManager,
  AssistantMemoryManager,
} from '~/modules/settings/agentMind/MemoryManagers';
import { AllowedChanges } from '../changes/AllowedChanges';
import { useChatEmployee } from '../sharedChat';

/** What the agent the chat is with remembers, to add to, correct or make it forget. */
export const MemoryPanel = ({ actsAs }: { actsAs: string | undefined }) => {
  const employee = useChatEmployee(actsAs);

  return (
    <ScrollArea className="min-h-0 flex-1" fitWidth>
      <div className="p-4">
        {!actsAs && <AssistantMemoryManager />}
        {actsAs && !employee && <Spinner className="mx-auto my-6" />}
        {employee && <AgentMemoryManager agent={employee} />}
        <AllowedChanges agentId={actsAs} />
      </div>
    </ScrollArea>
  );
};

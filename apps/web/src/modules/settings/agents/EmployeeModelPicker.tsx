import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { QueryState } from '~/components/QueryState';
import { AgentModelPicker, useAgentModels } from './AgentModelPicker';
import type { SavedAgent } from './savedAgent';
import { useSaveAgent } from './useSaveAgent';

const SavedModel = ({ saved, disabled }: { saved: SavedAgent; disabled: boolean }) => {
  const models = useAgentModels();
  const { shown, pending, change } = useSaveAgent(saved);
  const picked = models.pickedOf(shown);

  if (!models.choosable(saved.runsOn)) return null;

  return (
    <AgentModelPicker
      look="toolbar"
      models={models}
      picked={picked}
      // Until a change is saved, the model it ran on before says nothing about the default.
      shown={picked ?? (pending ? null : saved.runsOn)}
      disabled={disabled || pending}
      onPick={change}
    />
  );
};

/**
 * The model an agent runs on, changed from the box one writes to it in. It is the agent's own
 * setting, so its Settings show the same. Nothing where there is no other model to pick.
 */
export const EmployeeModelPicker = ({
  agentId,
  disabled = false,
}: {
  agentId: string;
  disabled?: boolean;
}) => {
  const agent = useQuery(orpc.agents.get.queryOptions({ input: { id: agentId } }));

  return (
    <QueryState query={agent} loading={<></>} className="min-w-0 flex-row p-0 text-left text-xs">
      {(saved) => <SavedModel saved={saved} disabled={disabled} />}
    </QueryState>
  );
};

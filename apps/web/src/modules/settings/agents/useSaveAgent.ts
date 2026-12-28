import type { AgentSettings } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { type SavedAgent, useRefreshAgent } from './savedAgent';
import { useFailed } from './useFailed';

/** Saves a change at once; `shown` has it from the click until the agent is read again. */
export const useSaveAgent = (saved: SavedAgent) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { toast } = useToast();
  const refresh = useRefreshAgent(saved.id);

  const update = useMutation(
    orpc.agents.update.mutationOptions({
      onSuccess: () => {
        toast({ title: t('saved', 'Saved') });

        return refresh();
      },
      onError: useFailed(),
    }),
  );

  return {
    shown: update.isPending ? { ...saved, ...update.variables } : saved,
    pending: update.isPending,
    change: (change: Partial<AgentSettings>) => update.mutate({ id: saved.id, ...change }),
  };
};

export type SaveAgent = ReturnType<typeof useSaveAgent>;

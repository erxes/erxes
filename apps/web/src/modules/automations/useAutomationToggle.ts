import type { Automation } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

/** On and off from a list: pause an active automation, turn the others on. */
export const useAutomationToggle = () => {
  const { t } = useTranslation('automations');
  const { toast } = useToast();
  const client = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, status }: Pick<Automation, 'id' | 'status'>) =>
      status === 'active'
        ? orpc.automations.pause.call({ id })
        : orpc.automations.activate.call({ id }),
    onSuccess: () => client.invalidateQueries({ queryKey: orpc.automations.key() }),
    onError: (error) =>
      toast({
        variant: 'destructive',
        title: t('toggle-failed', 'Could not turn it on'),
        description: messageOf(error),
      }),
  });
};

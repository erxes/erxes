import { messageOf, orpc } from '@erxes/core-contract/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { useLabelsT } from './i18n';

/** How the organisation's labels print. */
export const useLabelSettings = () => useQuery(orpc.productLabels.settings.queryOptions());

export const useSaveLabelSettings = () => {
  const t = useLabelsT();
  const { toast } = useToast();
  const client = useQueryClient();

  return useMutation(
    orpc.productLabels.saveSettings.mutationOptions({
      onSuccess: (saved) => {
        client.setQueryData(orpc.productLabels.settings.queryKey(), saved);
        toast({ variant: 'success', title: t('settings.saved') });
      },
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('settings.failed'),
          description: messageOf(error),
        }),
    }),
  );
};

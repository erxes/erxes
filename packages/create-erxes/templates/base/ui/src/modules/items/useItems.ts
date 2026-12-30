import type { InferClientOutputs } from '@orpc/client';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { Client } from '@__id__/api';
import { toast, useListFilterParams } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc, PLUGIN } from '~/orpc.ts';

type Outputs = InferClientOutputs<Client>['items'];

export type Item = Outputs['create'];

/** An item in core's side panel: `useOpenRecord().open({ contentType: ITEM_TYPE, contentId })`. */
export const ITEM_TYPE = `${PLUGIN}:item`;

/** Every page loaded so far, newest first, narrowed by the filter bar's conditions and search. */
export const useItems = () => {
  const filters = useListFilterParams();

  return useInfiniteQuery(
    orpc.items.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor, ...filters }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

/** Changes an item's fields. A refusal, such as a name already taken, says why. */
export const useUpdateItem = () => {
  const { t } = useTranslation('__id__');
  const queryClient = useQueryClient();

  return useMutation(
    orpc.items.update.mutationOptions({
      onError: (error) =>
        toast({
          variant: 'destructive',
          title: t('save-failed', 'Could not save'),
          description: error.message,
        }),
      onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.items.key() }),
    }),
  );
};

/**
 * Deletes an item. It leaves every loaded list at once and comes back if the
 * API refuses; the lists refetch either way.
 */
export const useRemoveItem = () => {
  const { t } = useTranslation('__id__');
  const queryClient = useQueryClient();
  const lists = { queryKey: orpc.items.list.key() };

  return useMutation(
    orpc.items.remove.mutationOptions({
      onMutate: async ({ id }) => {
        await queryClient.cancelQueries(lists);
        const before = queryClient.getQueriesData<InfiniteData<Outputs['list']>>(lists);

        queryClient.setQueriesData<InfiniteData<Outputs['list']>>(lists, (data) =>
          data
            ? {
                ...data,
                pages: data.pages.map((page) => ({
                  ...page,
                  items: page.items.filter((item) => item.id !== id),
                })),
              }
            : data,
        );

        return { before };
      },
      onError: (error, _input, context) => {
        for (const [key, data] of context?.before ?? []) queryClient.setQueryData(key, data);
        toast({
          variant: 'destructive',
          title: t('delete-failed', 'Could not delete'),
          description: error.message,
        });
      },
      onSettled: () => queryClient.invalidateQueries(lists),
    }),
  );
};

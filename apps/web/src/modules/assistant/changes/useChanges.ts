import type { AssistantChange } from '@erxes/core-contract';
import { messageOf, orpc } from '@erxes/core-contract/client';
import {
  matchQuery,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useToast } from 'erxes-ui';
import { createContext } from 'react';
import { useTranslation } from 'react-i18next';

/** The chat whose changes the member decides on, and how to tell its agent; null where they only read. */
export const ChangesContext = createContext<{
  threadId: string;
  tell: (text: string) => void;
} | null>(null);

/** Read again by each card and line that shows some: the run that made them just told of them. */
export const useThreadChanges = (threadId: string | undefined) =>
  useQuery({
    ...orpc.assistant.changes.queryOptions({ input: threadId ? { id: threadId } : skipToken }),
    refetchOnMount: 'always',
  });

/** The chat's changes, and everything a change may show on. */
export const useChangesRefresh = () => {
  const client = useQueryClient();

  return () => {
    void client.invalidateQueries({ queryKey: orpc.assistant.changes.key() });
    void client.invalidateQueries({ queryKey: orpc.assistant.allowances.key() });
    void client.invalidateQueries({
      predicate: (query) => !matchQuery({ queryKey: orpc.assistant.key() }, query),
    });
  };
};

export const useUndoChanges = (threadId: string) => {
  const { t } = useTranslation('assistant');
  const { toast } = useToast();
  const refresh = useChangesRefresh();

  const undo = useMutation(
    orpc.assistant.undoChanges.mutationOptions({
      onSuccess: ({ failed }) => {
        if (failed.length)
          toast({
            variant: 'destructive',
            title: t('changes.not-undone', {
              count: failed.length,
              defaultValue_one: '{{count}} change stays',
              defaultValue_other: '{{count}} changes stay',
            }),
            description: [...new Set(failed.map(({ reason }) => reason))].join(' '),
          });
      },
      onError: (error) => toast({ variant: 'destructive', title: messageOf(error) }),
      onSettled: refresh,
    }),
  );

  return {
    busy: undo.isPending,
    undo: (changes: AssistantChange[]) =>
      undo.mutate({
        id: threadId,
        changeIds: changes.flatMap(({ id, canUndo }) => (canUndo ? [id] : [])),
      }),
  };
};

import { UPDATE_TASK_MUTATION } from '@/task/graphql/mutations/updateTask';
import { GET_TASK } from '@/task/graphql/queries/getTask';
import { GET_TASKS } from '@/task/graphql/queries/getTasks';
import { useApolloClient } from '@apollo/client';
import { useToast } from 'erxes-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CONTACT_TASK_RECORDS_LIMIT } from './taskContactConnection';

export const useUnlinkTaskContact = (
  field: 'customerId' | 'companyId',
  contactId: string,
): {
  pendingTaskId: string | null;
  unlink: (taskId: string) => Promise<void>;
} => {
  const client = useApolloClient();
  const { t } = useTranslation('operation');
  const { toast } = useToast();
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const saving = useRef(false);

  const unlink = async (taskId: string) => {
    if (saving.current) return;
    saving.current = true;
    setPendingTaskId(taskId);
    const contactQuery = {
      query: GET_TASKS,
      variables: {
        filter: { [field]: contactId, limit: CONTACT_TASK_RECORDS_LIMIT },
      },
    };

    try {
      const { data } = await client.query({
        query: GET_TASK,
        variables: { _id: taskId },
        fetchPolicy: 'network-only',
      });
      if (data.getTask?.[field] !== contactId) {
        await client.query({ ...contactQuery, fetchPolicy: 'network-only' });
        toast({
          title: t(
            'task-contact-changed',
            'This task is no longer linked to this contact.',
          ),
        });
        return;
      }

      const result = await client.mutate({
        mutation: UPDATE_TASK_MUTATION,
        variables: { _id: taskId, [field]: null },
        update: (cache, { data: saved }) => {
          if (!saved?.updateTask) return;
          const previous = cache.readQuery(contactQuery);
          const page = previous?.getTasks;
          // Inactive filtered lists must also be fresh when reopened.
          cache.evict({ id: 'ROOT_QUERY', fieldName: 'getTasks' });
          if (!page?.list?.some((item) => item?._id === taskId)) return;
          cache.writeQuery({
            ...contactQuery,
            data: {
              getTasks: {
                ...page,
                list: page.list.filter((item) => item?._id !== taskId),
                totalCount:
                  page.totalCount === null
                    ? null
                    : Math.max(0, page.totalCount - 1),
              },
            },
          });
        },
      });
      if (!result.data?.updateTask)
        throw new Error(t('task-unlink-failed', 'Could not unlink task'));
      const refreshed = await client
        .refetchQueries({ include: [GET_TASKS] })
        .then(
          () => true,
          () => false,
        );
      toast({
        title: t('task-unlinked', 'Task unlinked'),
        description: refreshed
          ? undefined
          : t(
              'task-connected-refresh-failed',
              'Some task lists could not be refreshed.',
            ),
      });
    } catch (error) {
      toast({
        title: t('task-unlink-failed', 'Could not unlink task'),
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    } finally {
      saving.current = false;
      setPendingTaskId(null);
    }
  };

  return { pendingTaskId, unlink };
};

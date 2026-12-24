import type { ApolloClient } from '@apollo/client';
import type { ITask } from '@/task/types';
import type { ITaskFilter } from '~/gql/graphql';
import { GET_TASKS } from '@/task/graphql/queries/getTasks';

// A completed timeline can hold many pages in immutable ID order. A filtered
// lookup costs less than reloading them when a few tasks were edited in place.
export const reconcileTaskListChanges = async (
  client: ApolloClient<object>,
  query: { query: typeof GET_TASKS; variables: { filter: ITaskFilter } },
  changedIds: (string | null)[],
  isActive: () => boolean,
): Promise<boolean> => {
  const current = client.cache.readQuery(query)?.getTasks;
  const rows = current?.list;
  const filter = query.variables.filter;
  const ids = changedIds.filter((id): id is string => id !== null);
  // A scoped exit has no task payload. Incomplete pages cannot tell us whether
  // a changed task used to match beyond the loaded rows. Refresh in either case.
  if (
    !rows ||
    !filter.limit ||
    rows.length <= filter.limit ||
    rows.length !== current.totalCount ||
    current.pageInfo?.hasNextPage ||
    current.pageInfo?.hasPreviousPage ||
    ids.length !== changedIds.length ||
    ids.length >= Math.ceil(rows.length / filter.limit)
  )
    return false;

  const confirmed = new Map<string, ITask>();
  for (const id of ids) {
    if (!isActive()) return true;
    const { data } = await client.query({
      query: GET_TASKS,
      variables: {
        filter: {
          ...filter,
          _id: id,
          limit: 1,
          cursor: '',
          direction: 'forward',
        },
      },
      fetchPolicy: 'no-cache',
    });
    const task = data.getTasks?.list?.[0];
    if (task) confirmed.set(id, task);
  }
  if (!isActive()) return true;
  if (client.cache.readQuery(query)?.getTasks !== current) return false;

  const existing = new Set(rows.map((task) => task?._id));
  if (
    existing.has(undefined) ||
    existing.size !== current.totalCount ||
    ids.some((id) => existing.has(id) !== confirmed.has(id))
  )
    return false;
  if (confirmed.size) {
    client.cache.writeQuery({
      ...query,
      data: {
        getTasks: {
          ...current,
          list: rows.map((task) => task && (confirmed.get(task._id) ?? task)),
        },
      },
    });
  }
  return true;
};

import { gql } from '~/gql';

export const TASK_LIST_CHANGED = gql(`
  subscription operationTaskListChanged($filter: ITaskFilter) {
    operationTaskListChanged(filter: $filter) {
      type
      task {
        _id
      }
    }
  }
`);

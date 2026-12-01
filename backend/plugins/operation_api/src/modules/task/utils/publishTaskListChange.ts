import { graphqlPubsub } from 'erxes-api-shared/utils';
import type { ITaskDocument } from '@/task/@types/task';
import { taskListTopic } from '~/apollo/subscription';

export const publishTaskListChange = (
  subdomain: string,
  type: 'create' | 'update' | 'delete',
  task: ITaskDocument | null,
  previous?: ITaskDocument,
) => {
  const previousTask = previous && {
    _id: previous._id,
    teamId: previous.teamId,
    projectId: previous.projectId,
    assigneeId: previous.assigneeId,
    name: previous.name,
    status: previous.status,
    priority: previous.priority,
    createdBy: previous.createdBy,
    cycleId: previous.cycleId,
    estimatePoint: previous.estimatePoint,
  };
  void graphqlPubsub
    .publish(taskListTopic(subdomain), {
      operationTaskListChanged: { type, task },
      previousTask,
    })
    .catch((error: unknown) => {
      console.error('Could not publish task list change', error);
    });
};

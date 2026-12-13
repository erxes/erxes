//tslint:disable
// The gateway downloads this file and imports it as an ES module, where
// named imports from the CommonJS shared package are not resolvable, so the
// helper is kept local.
const escapeRegExp = (str) =>
  str.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
import { withFilter } from 'graphql-subscriptions';

export const taskListTopic = (subdomain) =>
  `operationTaskListChanged:${subdomain}`;

const matchesTaskList = (task, filter) => {
  if (!task) return false;
  if (!filter) return true;
  for (const field of [
    '_id',
    'status',
    'priority',
    'createdBy',
    'estimatePoint',
  ]) {
    if (filter[field] && task[field] !== filter[field]) return false;
  }
  if (
    filter.name &&
    !new RegExp(escapeRegExp(filter.name), 'i').test(task.name)
  )
    return false;

  if (filter.projectId && filter.projectId !== 'no-project') {
    if (task.projectId !== filter.projectId) return false;
  } else {
    if (filter.projectId === 'no-project' && task.projectId !== undefined)
      return false;
    if (filter.teamId && task.teamId !== filter.teamId) return false;
  }

  if (filter.assigneeId === 'no-assignee') {
    if (task.assigneeId != null) return false;
  } else {
    const assignee =
      filter.assigneeId ||
      (!filter.teamId && !filter.projectId && filter.userId);
    if (assignee && task.assigneeId !== assignee) return false;
  }

  if (filter.cycleFilter === 'noCycle') return task.cycleId == null;
  return (
    Boolean(filter.cycleFilter) ||
    !filter.cycleId ||
    task.cycleId === filter.cycleId
  );
};

export default {
  name: 'operation',
  typeDefs: `
      operationTaskChanged(_id: String!): TaskSubscription
      operationProjectChanged(_id: String!): ProjectSubscription
      operationTaskListChanged(filter: ITaskFilter): TaskSubscription
      operationProjectListChanged(filter: IProjectFilter): ProjectSubscription
      operationActivityChanged(contentId: String!): OperationActivitySubscription

		`,
  generateResolvers: (graphqlPubsub) => {
    return {
      operationActivityChanged: {
        resolve: (payload) => payload.operationActivityChanged,
        subscribe: (_, { contentId }) =>
          graphqlPubsub.asyncIterator(`operationActivityChanged:${contentId}`),
      },

      operationTaskChanged: {
        resolve: (payload) => payload.operationTaskChanged,
        subscribe: (_, { _id }) =>
          graphqlPubsub.asyncIterator(`operationTaskChanged:${_id}`),
      },
      operationProjectChanged: {
        resolve: (payload) => payload.operationProjectChanged,
        subscribe: (_, { _id }) =>
          graphqlPubsub.asyncIterator(`operationProjectChanged:${_id}`),
      },

      operationTaskListChanged: {
        resolve: ({ operationTaskListChanged }, { filter }) =>
          matchesTaskList(operationTaskListChanged.task, filter)
            ? operationTaskListChanged
            : { type: 'leave', task: null },
        subscribe: withFilter(
          (_, _args, context) => {
            if (!context?.user?._id || !context.subdomain) {
              throw new Error('Authentication required');
            }
            return graphqlPubsub.asyncIterator(
              taskListTopic(context.subdomain),
            );
          },
          ({ operationTaskListChanged, previousTask }, { filter }) =>
            matchesTaskList(operationTaskListChanged.task, filter) ||
            matchesTaskList(previousTask, filter),
        ),
      },

      operationProjectListChanged: {
        resolve: (payload) => payload.operationProjectListChanged,
        subscribe: withFilter(
          () => graphqlPubsub.asyncIterator('operationProjectListChanged'),
          async (payload, variables) => {
            const project = payload.operationProjectListChanged.project;
            const filter = variables.filter || {};

            if (filter._id && project._id === filter._id) {
              return true;
            }

            if (filter.name) {
              const regex = new RegExp(escapeRegExp(filter.name), 'i');
              if (!regex.test(project.name)) return false;
            }

            if (filter.status && project.status !== filter.status) return false;
            if (filter.priority && project.priority !== filter.priority)
              return false;

            if (
              filter.startDate &&
              new Date(project.startDate) < new Date(filter.startDate)
            )
              return false;

            if (
              filter.targetDate &&
              new Date(project.targetDate) < new Date(filter.targetDate)
            )
              return false;

            if (
              filter.createdAt &&
              new Date(project.createdAt) < new Date(filter.createdAt)
            )
              return false;

            if (filter.teamId && !project.teamIds.includes(filter.teamId)) {
              return false;
            }
            if (filter.createdBy && project.createdBy !== filter.createdBy)
              return false;
            if (filter.leadId && project.leadId !== filter.leadId) return false;

            return true;
          },
        ),
      },
    };
  },
};

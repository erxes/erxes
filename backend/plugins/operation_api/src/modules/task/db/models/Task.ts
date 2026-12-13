import { createActivity } from '@/activity/utils/createActivity';
import { STATUS_TYPES } from '@/status/constants/types';
import {
  ITask,
  ITaskDocument,
  ITaskFilter,
  ITaskUpdate,
} from '@/task/@types/task';
import { taskSchema } from '@/task/db/definitions/task';
import { taskScheduleUpdateFilter } from '@/task/utils/scheduleUpdate';
import { publishTaskListChange } from '@/task/utils/publishTaskListChange';
import { EventDispatcherReturn } from 'erxes-api-shared/core-modules';
import { escapeRegExp } from 'erxes-api-shared/utils';
import { Document } from 'mongodb';
import mongoose, { FilterQuery, FlattenMaps, Model } from 'mongoose';
import { IModels } from '~/connectionResolvers';
import { createNotifications } from '~/utils/notifications';

export interface ITaskModel extends Model<ITaskDocument> {
  getTask(_id: string): Promise<ITaskDocument>;
  getTasks(
    params: ITaskFilter,
  ): Promise<FlattenMaps<ITaskDocument>[] | Document[]>;
  createTask({
    doc,
    userId,
    subdomain,
  }: {
    doc: ITask & { triageId?: string };
    userId: string;
    subdomain: string;
  }): Promise<ITaskDocument>;
  updateTask({
    doc,
    userId,
    subdomain,
  }: {
    doc: ITaskUpdate;
    userId: string;
    subdomain: string;
  }): Promise<ITaskDocument>;
  removeTask(_id: string, subdomain: string): Promise<ITaskDocument>;
  moveCycle(
    cycleId: string,
    newCycleId: string,
  ): Promise<mongoose.Types.ObjectId[]>;
}

export const loadTaskClass = (
  models: IModels,
  { sendDbEventLog }: EventDispatcherReturn,
) => {
  class Task {
    public static async getTask(_id: string) {
      const Task = await models.Task.findOne({ _id }).lean();

      if (!Task) {
        throw new Error('Task not found');
      }

      return Task;
    }

    public static async getTasks(
      params: ITaskFilter,
    ): Promise<FlattenMaps<ITaskDocument>[] | Document[]> {
      const query = {} as FilterQuery<ITaskDocument>;

      if (params.assigneeId) {
        query.assigneeId = params.assigneeId;
      }

      if (params.name) {
        query.name = { $regex: escapeRegExp(params.name) };
      }

      if (params.status) {
        query.status = params.status;
      }

      if (params.priority) {
        query.priority = params.priority;
      }

      if (params.labelIds) {
        query.labelIds = { $in: params.labelIds };
      }

      if (params.tagIds) {
        query.tagIds = { $in: params.tagIds };
      }

      if (params.cycleId) {
        query.cycleId = params.cycleId;
      }

      if (params.projectId) {
        query.projectId = params.projectId;
      }

      if (params.milestoneId) {
        query.milestoneId = params.milestoneId;
      }

      if (params.createdAt) {
        query.createdAt = { $gte: params.createdAt };
      }

      return models.Task.find(query).lean();
    }

    public static async createTask({
      doc,
      userId,
      subdomain,
    }: {
      doc: ITask & { triageId?: string; _id?: mongoose.Types.ObjectId };
      userId: string;
      subdomain: string;
    }): Promise<ITaskDocument> {
      const [result] = await models.Task.aggregate([
        { $match: { teamId: doc.teamId } },
        { $group: { _id: null, maxNumber: { $max: '$number' } } },
      ]);

      const nextNumber = (result?.maxNumber || 0) + 1;

      if (!doc.status) {
        const statusDocument = await models.Status.findOne({
          teamId: doc.teamId,
          type: STATUS_TYPES.UNSTARTED,
        }).sort({ order: 1 });

        doc.status = statusDocument?._id;
      }

      const status = await models.Status.getStatus(doc.status || '');

      doc.statusType = status.type;

      if (doc.projectId && doc.teamId) {
        const project = await models.Project.findOne({ _id: doc.projectId });

        if (project && !project.teamIds.includes(doc.teamId)) {
          throw new Error('Task project is not in this team');
        }
      }

      if (doc.cycleId) {
        const cycle = await models.Cycle.findOne({ _id: doc.cycleId });

        if (cycle && cycle.isCompleted) {
          throw new Error('Cannot add task to completed cycle');
        }
      }

      const triageCreatorId = doc.triageId ? doc.createdBy : undefined;

      if (doc.triageId) {
        doc._id = new mongoose.Types.ObjectId(doc.triageId);

        delete doc.triageId;
      }

      doc.createdBy = triageCreatorId || userId;

      const task = await models.Task.insertOne({
        ...doc,
        number: nextNumber,
      });

      if (doc.assigneeId) {
        await createNotifications({
          contentType: 'task',
          contentTypeId: task._id,
          fromUserId: userId,
          subdomain,
          notificationType: 'taskAssignee',
          event: 'operation:task:taskAssignee',
          userIds: [doc.assigneeId],
          action: 'assignee',
          models,
        });
      }

      sendDbEventLog({
        action: 'create',
        docId: task._id,
        currentDocument: task.toObject(),
      });
      publishTaskListChange(subdomain, 'create', task);
      return task;
    }

    public static async updateTask({
      doc,
      userId,
      subdomain,
    }: {
      doc: ITaskUpdate;
      userId: string;
      subdomain: string;
    }) {
      const { _id, ...rest } = doc;

      const task = await models.Task.findOne({ _id });

      if (!task) {
        throw new Error('Task not found');
      }

      const scheduleFilter = taskScheduleUpdateFilter(task, doc);

      if (doc.status && doc.status !== task.status) {
        rest.statusChangedDate = new Date();
        const status = await models.Status.getStatus(doc.status || '');
        rest.statusType = status.type;
      }

      const newTeamId = doc.teamId;
      const teamChanged =
        newTeamId && newTeamId.toString() !== task.teamId.toString();
      if (teamChanged) {
        if (task.projectId) {
          const project = await models.Project.findOne({ _id: task.projectId });

          if (project && !project.teamIds.includes(newTeamId)) {
            throw new Error('Task project is not in this team');
          }
        }

        const [result] = await models.Task.aggregate([
          { $match: { teamId: doc.teamId } },
          { $group: { _id: null, maxNumber: { $max: '$number' } } },
        ]);

        const status = await models.Status.getStatus(task.status || '');

        const newStatus = await models.Status.findOne({
          teamId: doc.teamId,
          type: status.type,
        });

        const nextNumber = (result?.maxNumber || 0) + 1;

        rest.number = nextNumber;
        rest.status = newStatus?._id;
        rest.cycleId = null;
      }

      let targetCycleId: string | undefined;
      if (doc.targetDate) {
        const teamId = doc.teamId || task.teamId;
        const targetDate = new Date(doc.targetDate);

        const matchingCycle = await models.Cycle.findOne({
          teamId,
          isCompleted: false,
          startDate: { $lte: targetDate },
          endDate: { $gte: targetDate },
        });

        if (
          matchingCycle &&
          matchingCycle._id.toString() !== task.cycleId?.toString()
        ) {
          rest.cycleId = matchingCycle._id;
          targetCycleId = matchingCycle._id.toString();
        }
      }

      const previousTask = await models.Task.findOneAndUpdate(
        { _id, ...scheduleFilter },
        { $set: { ...rest } },
        { new: false },
      );
      if (!previousTask) {
        throw new Error(
          Object.keys(scheduleFilter).length
            ? 'Task dates have changed or the task was removed. Reload the task and try again.'
            : 'Task not found',
        );
      }
      // Another edit can commit between the initial read and this write.
      // Route the actual pre-image to its former list, even after a deletion.
      const updatedTask = await models.Task.findOne({ _id });
      publishTaskListChange(subdomain, 'update', updatedTask, previousTask);
      if (!updatedTask) throw new Error('Task not found');
      sendDbEventLog({
        action: 'update',
        docId: updatedTask._id,
        currentDocument: updatedTask.toObject(),
        prevDocument: previousTask.toObject(),
      });
      if (teamChanged) {
        await models.Activity.deleteMany({
          contentId: task._id,
          module: 'STATUS',
        });
      }
      await createActivity({
        contentType: 'task',
        oldDoc: previousTask,
        newDoc: doc,
        subdomain,
        userId,
        contentId: task._id,
      });

      if (doc.assigneeId && doc.assigneeId !== userId) {
        await createNotifications({
          contentType: 'task',
          contentTypeId: task._id,
          fromUserId: userId,
          subdomain,
          notificationType: 'taskAssignee',
          event: 'operation:task:taskAssignee',
          userIds: [doc.assigneeId],
          action: 'assignee',
          models,
        });
      }
      if (targetCycleId) {
        await models.Activity.createActivity({
          action: 'CHANGED',
          contentId: task._id,
          module: 'CYCLE',
          metadata: {
            newValue: targetCycleId,
            previousValue: previousTask.cycleId?.toString(),
          },
          createdBy: userId,
        });
      }
      return updatedTask;
    }

    public static async removeTask(_id: string, subdomain: string) {
      const deletedTask = await models.Task.findOneAndDelete({ _id });
      if (!deletedTask) throw new Error('Task not found');
      sendDbEventLog({ action: 'delete', docId: deletedTask._id });
      publishTaskListChange(subdomain, 'delete', deletedTask);
      return deletedTask;
    }

    public static async moveCycle(cycleId: string, newCycleId: string) {
      const taskIds = await models.Task.find({
        cycleId,
        statusType: { $nin: [STATUS_TYPES.COMPLETED, STATUS_TYPES.CANCELLED] },
      }).distinct('_id');

      for (const taskId of taskIds) {
        await models.Activity.createActivity({
          action: 'CHANGED',
          contentId: taskId,
          module: 'CYCLE',
          metadata: {
            newValue: newCycleId,
            previousValue: cycleId,
          },
          createdBy: 'system',
        });
      }

      await models.Task.updateMany(
        { _id: { $in: taskIds } },
        { $set: { cycleId: newCycleId, statusChangedDate: new Date() } },
      );

      sendDbEventLog({
        action: 'updateMany',
        docIds: taskIds,
        updateDescription: {
          updated: {
            cycleId: { prev: cycleId, current: newCycleId },
            statusChangedDate: { current: new Date() },
          },
        },
      });

      return taskIds;
    }
  }

  taskSchema.loadClass(Task);

  return taskSchema;
};

import type { Db } from '@erxes/core-db';
import { notFound } from '~/http/errors';
import { findThread } from '../threads.service';

/** The caller's own chat with this AI employee; any other chat is not found. */
export const employeeThread = async (client: Db, threadId: string, employeeUserId: string) => {
  const thread = await findThread(client, threadId);

  if (thread.actsAs !== employeeUserId) throw notFound('Thread');

  return thread;
};

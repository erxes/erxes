import { Job } from 'bullmq';
import {
  getEnv,
  getSaasOrganizations,
  sendWorkerQueue,
} from 'erxes-api-shared/utils';
import { generateModels } from '~/connectionResolvers';
import { revalidateSitePosts } from '@/cms/utils/siteRevalidate';

/**
 * Scheduler tick handler: enqueues one scheduled-posts check per organization
 * (every org in saas mode, the single `os` tenant otherwise).
 */
export const scheduledPostsDispatcher = async () => {
  const VERSION = getEnv({ name: 'VERSION' });
  const scheduleQueue = sendWorkerQueue('content', 'schedule');

  if (VERSION && VERSION === 'saas') {
    const orgs = await getSaasOrganizations();

    await Promise.all(
      orgs.map((org: { subdomain: string }) =>
        scheduleQueue.add('schedule', { subdomain: org.subdomain }),
      ),
    );
  } else {
    await scheduleQueue.add('schedule', { subdomain: 'os' });
  }

  return 'success';
};

/**
 * Publishes scheduled posts whose scheduledDate has passed (keeping an
 * existing publishedDate) and archives published posts whose autoArchiveDate
 * has passed, for the organization named in the job data.
 */
export const processScheduledPosts = async (job: Job) => {
  const { subdomain } = job?.data ?? {};

  const models = await generateModels(subdomain);
  const now = new Date();

  const fields = {
    _id: 1,
    clientPortalId: 1,
    slug: 1,
    status: 1,
    categoryIds: 1,
  };

  // Read the due posts first so their websites can be told which changed.
  const duePublish = await models.Posts.find(
    { status: 'scheduled', scheduledDate: { $lte: now } },
    fields,
  ).lean();

  const publishResult = await models.Posts.updateMany(
    {
      _id: { $in: duePublish.map((post) => post._id) },
      status: 'scheduled',
    },
    [
      {
        $set: {
          status: 'published',
          publishedDate: { $ifNull: ['$publishedDate', '$$NOW'] },
        },
      },
    ],
  );

  const dueArchive = await models.Posts.find(
    { status: 'published', autoArchiveDate: { $lte: now } },
    fields,
  ).lean();

  const archiveResult = await models.Posts.updateMany(
    {
      _id: { $in: dueArchive.map((post) => post._id) },
      status: 'published',
    },
    { $set: { status: 'archived' } },
  );

  await revalidateSitePosts(models, [
    ...duePublish.map((post) => ({
      before: post,
      after: { ...post, status: 'published' },
    })),
    ...dueArchive.map((post) => ({
      before: post,
      after: { ...post, status: 'archived' },
    })),
  ]);

  if (publishResult.modifiedCount || archiveResult.modifiedCount) {
    console.log(
      `[content:schedule] org: ${subdomain}, published: ${publishResult.modifiedCount}, archived: ${archiveResult.modifiedCount}`,
    );
  }
};

import { IModels } from '~/connectionResolvers';

// Tells a CMS's website that posts changed, so it can refresh its cached
// pages at once instead of waiting for them to expire. Each CMS opts in by
// setting revalidateUrl (and revalidateSecret, sent as a Bearer token) in its
// settings.
//
// Only changes a visitor could see are sent: a post that is published before
// or after the change. Drafts edited in the editor send nothing.
//
// The call never fails or delays the editor's save: it runs in the
// background, is retried once, and errors are only logged.

type PostSnapshot = {
  _id: string;
  clientPortalId: string;
  slug?: string | null;
  status?: string | null;
  categoryIds?: string[] | null;
};

export type PostChange = {
  before?: PostSnapshot | null;
  after?: PostSnapshot | null;
};

type RevalidatePost = {
  _id: string;
  slug?: string;
  previousSlug?: string;
  status: string;
  categoryIds: string[];
};

const TIMEOUT_MS = 5000;
const RETRY_DELAY_MS = 2000;

const plain = <T>(doc: T): T =>
  doc && typeof (doc as { toObject?: () => T }).toObject === 'function'
    ? (doc as unknown as { toObject: () => T }).toObject()
    : doc;

const isVisible = (post?: PostSnapshot | null) => post?.status === 'published';

export const toRevalidatePosts = (changes: PostChange[]) => {
  const byPortal = new Map<string, RevalidatePost[]>();

  for (const change of changes) {
    const before = plain(change.before);
    const after = plain(change.after);

    if (!isVisible(before) && !isVisible(after)) continue;

    const current = after || before;
    if (!current?._id || !current.clientPortalId) continue;

    const slug = after?.slug || before?.slug || undefined;
    const previousSlug =
      before?.slug && after?.slug && before.slug !== after.slug
        ? before.slug
        : undefined;

    const categoryIds = [
      ...new Set([
        ...(before?.categoryIds || []),
        ...(after?.categoryIds || []),
      ]),
    ];

    const list = byPortal.get(current.clientPortalId) || [];
    list.push({
      _id: String(current._id),
      ...(slug ? { slug } : {}),
      ...(previousSlug ? { previousSlug } : {}),
      status: after?.status || 'removed',
      categoryIds,
    });
    byPortal.set(current.clientPortalId, list);
  }

  return byPortal;
};

const post = async (url: string, secret: string | undefined, body: string) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
    },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  await response.body?.cancel().catch(() => undefined);

  if (!response.ok) {
    throw new Error(`site answered ${response.status}`);
  }
};

const send = async (
  url: string,
  secret: string | undefined,
  payload: unknown,
) => {
  const body = JSON.stringify(payload);

  try {
    await post(url, secret, body);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    await post(url, secret, body);
  }
};

const notify = async (models: IModels, changes: PostChange[]) => {
  const byPortal = toRevalidatePosts(changes);
  if (!byPortal.size) return;

  const sites = await models.CMS.find(
    {
      clientPortalId: { $in: [...byPortal.keys()] },
      revalidateUrl: { $nin: [null, ''] },
    },
    { clientPortalId: 1, revalidateUrl: 1, revalidateSecret: 1 },
  ).lean();

  await Promise.all(
    sites.map(async (site) => {
      const posts = byPortal.get(site.clientPortalId);
      if (!posts?.length || !site.revalidateUrl) return;

      try {
        await send(site.revalidateUrl, site.revalidateSecret, {
          event: 'posts.changed',
          clientPortalId: site.clientPortalId,
          posts,
        });
      } catch (error) {
        console.error(
          `[content:revalidate] ${site.revalidateUrl}: ${
            error instanceof Error ? error.message : error
          }`,
        );
      }
    }),
  );
};

/**
 * Tells the posts' websites to refresh. Never rejects: mutations call it
 * without awaiting it (`void revalidateSitePosts(...)`) so the save is not
 * delayed; the scheduler awaits it.
 */
export const revalidateSitePosts = (
  models: IModels,
  changes: PostChange[],
): Promise<void> =>
  notify(models, changes).catch((error) =>
    console.error('[content:revalidate]', error),
  );

import { revalidateSitePosts, toRevalidatePosts } from '../siteRevalidate';

const post = (overrides: Record<string, unknown> = {}) => ({
  _id: 'p1',
  clientPortalId: 'cpA',
  slug: 'first',
  status: 'published',
  categoryIds: ['c1'],
  ...overrides,
});

describe('toRevalidatePosts', () => {
  test('ignores changes to posts that were never visible', () => {
    const byPortal = toRevalidatePosts([
      { after: post({ status: 'draft' }) },
      {
        before: post({ status: 'draft' }),
        after: post({ status: 'scheduled' }),
      },
    ]);

    expect(byPortal.size).toBe(0);
  });

  test('reports publishing, unpublishing and removal', () => {
    const byPortal = toRevalidatePosts([
      {
        before: post({ _id: 'a', status: 'draft' }),
        after: post({ _id: 'a' }),
      },
      {
        before: post({ _id: 'b' }),
        after: post({ _id: 'b', status: 'archived' }),
      },
      { before: post({ _id: 'c' }) },
    ]);

    expect(byPortal.get('cpA')).toEqual([
      { _id: 'a', slug: 'first', status: 'published', categoryIds: ['c1'] },
      { _id: 'b', slug: 'first', status: 'archived', categoryIds: ['c1'] },
      { _id: 'c', slug: 'first', status: 'removed', categoryIds: ['c1'] },
    ]);
  });

  test('keeps the old slug and both category sets when they change', () => {
    const byPortal = toRevalidatePosts([
      {
        before: post({ slug: 'old', categoryIds: ['c1'] }),
        after: post({ slug: 'new', categoryIds: ['c2'] }),
      },
    ]);

    expect(byPortal.get('cpA')).toEqual([
      {
        _id: 'p1',
        slug: 'new',
        previousSlug: 'old',
        status: 'published',
        categoryIds: ['c1', 'c2'],
      },
    ]);
  });

  test('groups posts by website', () => {
    const byPortal = toRevalidatePosts([
      { after: post({ _id: 'a', clientPortalId: 'cpA' }) },
      { after: post({ _id: 'b', clientPortalId: 'cpB' }) },
    ]);

    expect([...byPortal.keys()]).toEqual(['cpA', 'cpB']);
  });

  test('reads mongoose documents through toObject', () => {
    const doc = { toObject: () => post() };
    const byPortal = toRevalidatePosts([{ after: doc as never }]);

    expect(byPortal.get('cpA')?.[0]._id).toBe('p1');
  });
});

describe('revalidateSitePosts', () => {
  const lean = jest.fn();
  const models = { CMS: { find: jest.fn(() => ({ lean })) } } as never;
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    global.fetch = fetchMock as never;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('posts the changed posts to the site with its secret', async () => {
    lean.mockResolvedValue([
      {
        clientPortalId: 'cpA',
        revalidateUrl: 'https://site.test/api/revalidate',
        revalidateSecret: 's3cret',
      },
    ]);
    fetchMock.mockResolvedValue({ ok: true, status: 200, body: null });

    await revalidateSitePosts(models, [{ after: post() }]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://site.test/api/revalidate');
    expect(init.headers.Authorization).toBe('Bearer s3cret');
    expect(JSON.parse(init.body)).toEqual({
      event: 'posts.changed',
      clientPortalId: 'cpA',
      posts: [
        { _id: 'p1', slug: 'first', status: 'published', categoryIds: ['c1'] },
      ],
    });
  });

  test('does not look up sites when nothing visible changed', async () => {
    await revalidateSitePosts(models, [{ after: post({ status: 'draft' }) }]);

    expect(lean).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('retries once, then logs instead of throwing', async () => {
    lean.mockResolvedValue([
      { clientPortalId: 'cpA', revalidateUrl: 'https://site.test/r' },
    ]);
    fetchMock.mockResolvedValue({ ok: false, status: 500, body: null });

    const done = revalidateSitePosts(models, [{ after: post() }]);
    await jest.runAllTimersAsync();
    await expect(done).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('site answered 500'),
    );
  });
});

import { assistantThreads, files, newId } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { purgeDeletedFiles } from '~/modules/files/cleanup';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const REPORT =
  '<h1>Q3 sales</h1><ul class="kpis"><li class="kpi"><span>Won</span><strong>12</strong></li></ul>';

const notFound = { status: 404, code: 'NOT_FOUND' };

const fileRow = async (id: string) => {
  const [row] = await adminDb().select().from(files).where(eq(files.id, id));

  return row;
};

/** Published reports: stored as private files, served to anyone at an unguessable address. */
describe('published artifacts', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const threads = { owner: newId(), member: newId() };

  const open = (url: string) => fetch(t.url(url), { redirect: 'manual' });

  beforeAll(async () => {
    await adminDb()
      .insert(assistantThreads)
      .values([
        { id: threads.owner, orgId: t.ids.org, userId: t.ids.owner, title: 'Sales' },
        { id: threads.member, orgId: t.ids.org, userId: t.ids.member, title: 'Mine' },
      ]);
  });

  it('publishes a report anyone opens at its link, with strict headers and no script', async () => {
    const published = await t.member().assistant.publishArtifact({
      title: 'Q3 <sales>',
      content: `${REPORT}<script>alert(1)</script><img src="https://tracker.example/p.png" onerror="alert(1)"><a href="https://erxes.io">erxes</a>`,
      threadId: threads.member,
      artifactKey: 'call-1',
    });

    expect(published).toMatchObject({
      title: 'Q3 <sales>',
      threadId: threads.member,
      artifactKey: 'call-1',
      createdBy: t.ids.member,
      url: `/core/v1/artifacts/${published.slug}`,
    });
    expect(published.slug).toMatch(/^[\w-]{32}$/);

    const page = await open(published.url);
    const html = await page.text();

    expect(page.status).toBe(200);
    expect(Object.fromEntries(page.headers)).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'cross-origin',
      'x-robots-tag': 'noindex, nofollow, noarchive',
      'cache-control': 'public, max-age=60, must-revalidate',
    });
    expect(page.headers.get('content-security-policy')).toMatch(
      /^sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none';.*script-src 'none';.*frame-ancestors 'none'/,
    );
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<title>Q3 &lt;sales&gt;</title>');
    expect(html).toContain(REPORT);
    expect(html).toContain(
      '<a href="https://erxes.io/" target="_blank" rel="noopener noreferrer">erxes</a>',
    );
    expect(html).not.toMatch(/<script|onerror|tracker\.example/);
  });

  it('keeps the page in a private file the public file address never serves', async () => {
    const published = await t
      .owner()
      .assistant.publishArtifact({ title: 'Private', content: REPORT });

    const file = await fileRow(published.fileId);

    expect(file).toMatchObject({
      public: false,
      status: 'ready',
      contentType: 'text/html',
      source: 'assistant_artifact',
      name: 'Private.html',
      actorId: t.ids.owner,
    });
    expect((await open(`/core/v1/files/public/${published.fileId}`)).status).toBe(404);
  });

  it('answers a chat’s report published again with its existing link', async () => {
    const first = await t.owner().assistant.publishArtifact({
      title: 'Again',
      content: REPORT,
      threadId: threads.owner,
      artifactKey: 'call-again',
    });

    const second = await t.owner().assistant.publishArtifact({
      title: 'Again',
      content: `${REPORT}<p>changed</p>`,
      threadId: threads.owner,
      artifactKey: 'call-again',
    });

    expect(second).toEqual(first);
  });

  it('publishes only from the member’s own conversations', async () => {
    await expect(
      t
        .member()
        .assistant.publishArtifact({ title: 'X', content: REPORT, threadId: threads.owner }),
    ).rejects.toMatchObject(notFound);

    await expect(
      t.other().assistant.publishArtifact({ title: 'X', content: REPORT, threadId: threads.owner }),
    ).rejects.toMatchObject(notFound);
  });

  it('lists a member’s own reports, and the organisation’s to those who moderate them', async () => {
    const mine = await t.member().assistant.publishArtifact({ title: 'Listed', content: REPORT });
    const members = await t.member().assistant.listPublishedArtifacts({});
    const owners = await t.owner().assistant.listPublishedArtifacts({});
    const others = await t.other().assistant.listPublishedArtifacts({});

    expect(members.data.map((row) => row.createdBy)).toEqual(members.data.map(() => t.ids.member));
    expect(members.data[0]).toMatchObject({ id: mine.id, url: mine.url });
    expect(owners.data.map((row) => row.id)).toContain(mine.id);
    expect(others.data).toEqual([]);

    const inChat = await t.member().assistant.listPublishedArtifacts({ threadId: threads.member });

    expect(inChat.data.map((row) => row.artifactKey)).toEqual(['call-1']);
  });

  it('lets only who published, or a moderator, unpublish; then the link and the file are gone', async () => {
    const owners = await t.owner().assistant.publishArtifact({ title: 'Owner’s', content: REPORT });

    const members = await t
      .member()
      .assistant.publishArtifact({ title: 'Member’s', content: REPORT });

    await expect(t.member().assistant.unpublishArtifact({ id: owners.id })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
    await expect(t.other().assistant.unpublishArtifact({ id: owners.id })).rejects.toMatchObject(
      notFound,
    );
    expect((await open(owners.url)).status).toBe(200);

    await expect(t.owner().assistant.unpublishArtifact({ id: members.id })).resolves.toEqual({
      ok: true,
    });
    await expect(t.owner().assistant.unpublishArtifact({ id: owners.id })).resolves.toEqual({
      ok: true,
    });

    expect((await open(owners.url)).status).toBe(404);
    expect((await open(members.url)).status).toBe(404);
    expect(await fileRow(owners.fileId)).toMatchObject({ status: 'deleting' });
    await expect(t.owner().files.get({ id: owners.fileId })).rejects.toMatchObject(notFound);
    await expect(t.owner().assistant.unpublishArtifact({ id: owners.id })).rejects.toMatchObject(
      notFound,
    );

    await purgeDeletedFiles();

    expect(await fileRow(owners.fileId)).toBeUndefined();
  });

  it('answers 404 alike for a malformed, unknown or deleted file’s link', async () => {
    const published = await t.owner().assistant.publishArtifact({ title: 'Gone', content: REPORT });

    await adminDb().update(files).set({ status: 'deleting' }).where(eq(files.id, published.fileId));

    const answers = await Promise.all(
      [
        published.url,
        '/core/v1/artifacts/short',
        `/core/v1/artifacts/${'A'.repeat(32)}`,
        '/core/v1/artifacts/..%2F..%2Fetc%2Fpasswd',
      ].map(async (url) => (await open(url)).status),
    );

    expect(answers).toEqual([404, 404, 404, 404]);
  });

  it('audits publishing and unpublishing', async () => {
    const published = await t
      .owner()
      .assistant.publishArtifact({ title: 'Audited', content: REPORT });

    await t.owner().assistant.unpublishArtifact({ id: published.id });

    const { data } = await t.owner().audit.list({ targetId: published.id });

    expect(data.map((entry) => entry.action).toSorted()).toEqual([
      'artifact.published',
      'artifact.unpublished',
    ]);
  });
});

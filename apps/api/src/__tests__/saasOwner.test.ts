import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { handoff, useSaas } from './saasSupport';
import { useTestServer } from './support';

const ORG_ID = 'saasOrg0000000001';
const OWNER_PATH = `/organizations/${ORG_ID}/owner`;

describe('SaaS: erxes.io changes a workspace’s owner', { timeout: 300_000 }, () => {
  useTestDatabase();

  const server = useTestServer();
  const { enable, fromErxesIo } = useSaas(server);

  const openWorkspace = async (email: string) => {
    const token = await handoff(email);

    const response = await fetch(server.url(`/core/v1/saas/login?token=${token}`), {
      redirect: 'manual',
      headers: { 'x-forwarded-host': 'cloud.next.erxes.io' },
    });

    const cookie = response.headers
      .getSetCookie()
      .find((item) => item.startsWith('erxes_session='))
      ?.split(';')[0];

    return { location: response.headers.get('location'), ...server.browser(cookie) };
  };

  const roleOf = async (email: string) => {
    const { api } = await openWorkspace(email);

    return (await api.auth.me({})).user.role;
  };

  it('gives a newcomer the workspace: erxes.io’s link lets them in as owner, the old owner as admin', async () => {
    enable();
    await fromErxesIo('PUT', `/organizations/${ORG_ID}`, {
      organization: { subdomain: 'cloud', name: 'Cloud Co' },
      owner: { email: 'old@cloud.mn' },
    });
    expect((await openWorkspace('new@cloud.mn')).location).toMatch(/signin=failed/);

    const change = { email: 'New@cloud.mn', fullName: 'New Owner', previousEmail: 'old@cloud.mn' };

    expect((await fromErxesIo('PUT', OWNER_PATH, change, 'wrong-token')).status).toBe(401);
    expect(await fromErxesIo('PUT', OWNER_PATH, change)).toMatchObject({
      status: 200,
      body: { email: 'new@cloud.mn' },
    });
    expect(await roleOf('new@cloud.mn')).toBe('owner');
    expect(await roleOf('old@cloud.mn')).toBe('admin');
  });

  it('asked again, changes nothing', async () => {
    const change = { email: 'new@cloud.mn', previousEmail: 'old@cloud.mn' };

    expect((await fromErxesIo('PUT', OWNER_PATH, change)).status).toBe(200);

    const { api } = await openWorkspace('new@cloud.mn');
    const team = await api.users.list({});

    expect(Object.fromEntries(team.data.map(({ email, role }) => [email, role]))).toEqual({
      'new@cloud.mn': 'owner',
      'old@cloud.mn': 'admin',
    });
    expect(team.data).toHaveLength(2);
  });

  it('gives it back to a disabled member, who signs in again as owner', async () => {
    const { api } = await openWorkspace('new@cloud.mn');
    const old = (await api.users.list({})).data.find(({ email }) => email === 'old@cloud.mn');

    await api.users.disable({ id: old?.id ?? '' });
    expect((await openWorkspace('old@cloud.mn')).location).toMatch(/signin=failed/);

    const change = { email: 'old@cloud.mn', previousEmail: 'new@cloud.mn' };

    expect((await fromErxesIo('PUT', OWNER_PATH, change)).status).toBe(200);
    expect(await roleOf('old@cloud.mn')).toBe('owner');
    expect(await roleOf('new@cloud.mn')).toBe('admin');

    const enabled = await api.audit.list({ action: 'user.enabled', targetId: old?.id });

    expect(enabled.data).toMatchObject([{ changes: { status: ['disabled', 'active'] } }]);
  });

  it('refuses an unknown or deleted workspace and a bad email', async () => {
    const change = { email: 'new@cloud.mn' };

    expect((await fromErxesIo('PUT', '/organizations/nope/owner', change)).status).toBe(404);
    expect((await fromErxesIo('PUT', OWNER_PATH, { email: 'nope' })).status).toBe(400);

    await fromErxesIo('DELETE', `/organizations/${ORG_ID}`);
    expect((await fromErxesIo('PUT', OWNER_PATH, change)).body).toMatchObject({
      code: 'WORKSPACE_DELETED',
    });
  });
});

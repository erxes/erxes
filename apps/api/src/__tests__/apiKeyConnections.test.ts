import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { SETUP } from './apiKeySupport';
import { useTestDatabase } from './db';
import { fakeGateway, urlOf } from './fakeGateway';
import { useTwoOrgs } from './support';

const OWN_TOKEN = 'ghp_owner_own';

describe("A key and its maker's own connections", () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const github = fakeGateway([
    ['GET https://api.github.com/user/repos', [{ name: 'shop', owner: { login: 'dana' } }]],
    ['GET https://api.github.com/user', { login: 'dana' }],
  ]);

  const settingsKey = async (access: 'read' | 'write') =>
    (
      await t.owner().apiKeys.create({
        ...SETUP,
        areas: { settings: access },
        name: `Settings ${access}`,
        lifetimeDays: 30,
      })
    ).key;

  beforeAll(async () => {
    const realFetch = globalThis.fetch;

    vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) =>
      urlOf(input).startsWith('https://api.github.com/')
        ? github.fetch(input, init)
        : realFetch(input, init),
    );

    await t.owner().integrations.connect({
      key: 'github',
      name: 'Dana own',
      scope: 'personal',
      keys: { accessToken: OWN_TOKEN },
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("never lists the maker's personal connections to the key", async () => {
    const own = await t.owner().integrations.connections({ key: 'github' });

    expect(own.data.map((connection) => connection.name)).toEqual(['Dana own']);

    const byKey = await t.client(await settingsKey('read')).integrations.connections({
      key: 'github',
    });

    expect(byKey.data).toEqual([]);
  });

  it("never reads through the maker's personal connection", async () => {
    const key = t.client(await settingsKey('read'));
    const before = github.calls.length;

    await expect(
      key.integrations.records({ key: 'github', recordType: 'owner' }),
    ).rejects.toMatchObject({ status: 409, code: 'NOT_CONNECTED' });
    expect(github.calls.slice(before).map((call) => call.auth)).toEqual([]);
  });

  it('refuses a personal connection made with a key', async () => {
    const key = t.client(await settingsKey('write'));

    await expect(
      key.integrations.connect({
        key: 'github',
        name: 'Through a key',
        scope: 'personal',
        keys: { accessToken: 'ghp_key' },
      }),
    ).rejects.toMatchObject({ status: 403, code: 'NOT_ALLOWED' });

    expect((await t.owner().integrations.connections({ key: 'github' })).data).toHaveLength(1);
  });
});

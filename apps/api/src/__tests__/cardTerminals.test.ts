import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

describe('card terminals (decision 56)', { timeout: 300_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const register = (connections: { integration: string; reason: string }[]) =>
    t.pluginToken().then((token) =>
      t.client(token).plugins.registerManifest({
        title: 'HR',
        version: '1',
        scopes: [],
        connections,
      }),
    );

  it('lists each bank’s terminal under Card terminals', async () => {
    const listed = (await t.owner().integrations.list()).data.filter(
      (item) => item.category === 'card_terminals',
    );

    expect(listed.map((item) => item.key).toSorted()).toEqual([
      'capitron-terminal',
      'golomt-terminal',
      'khanbank-terminal',
      'statebank-terminal',
      'tdb-terminal',
    ]);

    for (const key of ['golomt-terminal', 'statebank-terminal'])
      expect(listed.find((item) => item.key === key)?.fields).toEqual([
        expect.objectContaining({ key: 'address', optional: true }),
        expect.objectContaining({ key: 'terminalId', optional: false }),
        expect.objectContaining({ key: 'devicePort', optional: true }),
      ]);
  });

  it('keeps a terminal’s app on the till’s own computer', async () => {
    await expect(
      t.owner().integrations.connect({
        key: 'khanbank-terminal',
        name: 'Till 1',
        keys: { address: 'https://example.com:27028' },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('gives a plugin the owner approved its terminals’ settings, and no token', async () => {
    const { id } = await t.owner().integrations.connect({
      key: 'golomt-terminal',
      name: 'Till 2',
      keys: { address: 'http://localhost:8500', terminalId: '13152634', devicePort: '9' },
    });

    await register([{ integration: 'golomt-terminal', reason: 'Card payments at the till' }]);

    expect((await t.hr().integrations.usable({ key: 'golomt-terminal' })).data).toEqual([
      expect.objectContaining({
        id,
        name: 'Till 2',
        settings: { address: 'http://localhost:8500', terminalId: '13152634', devicePort: '9' },
      }),
    ]);
    await expect(t.hr().integrations.credentials({ id })).rejects.toMatchObject({
      status: 409,
      code: 'NOT_CONNECTED',
    });
    await expect(t.hr().integrations.usable({ key: 'khanbank-terminal' })).rejects.toMatchObject({
      status: 403,
      code: 'SCOPE_REQUIRED',
    });
  });
});

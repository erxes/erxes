import { afterAll, describe, expect, it, vi } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { items } from '#/db/schema.ts';
import { helperSetup } from '#/modules/helper/helper.ts';
import { clientAs } from '#/test/client.ts';

const itemOf = async (orgId: string, name: string, description: string) => {
  const [item] = await withOrg(orgId, (tx) =>
    tx.insert(items).values({ orgId, name, description, createdBy: 'user-1' }).returning(),
  );

  if (!item) throw new Error('no item');

  return item;
};

const request = (orgId: string, instance: string) => ({
  orgId,
  key: 'helper',
  instance,
  conversation: 'user-1',
});

/**
 * Core as the helper reaches it, a plugin token and then the agent's answer, in place before
 * the core client is made; `asked` keeps what core received.
 */
const { asked } = vi.hoisted(() => {
  const calls: { path: string; body: unknown }[] = [];
  const realFetch = globalThis.fetch;

  const fakeCore = async (call: Request) => {
    const { pathname } = new URL(call.url);

    if (pathname.endsWith('/plugins/token')) {
      return Response.json({ access_token: 'core-token', expires_in: 900 });
    }

    calls.push({ path: pathname, body: await call.json() });

    return Response.json({ answer: 'Oak legs.', blocks: [], model: 'm', handedOff: null });
  };

  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    const call = new Request(input, init);

    return new URL(call.url).pathname.startsWith('/core/v1/') ? fakeCore(call) : realFetch(call);
  });

  return { asked: calls };
});

describe('helper', () => {
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("answers core's setup with what the organisation's item says, for the team", async () => {
    const item = await itemOf('org-a', 'Blue chair', 'Oak legs, ships in 3 days');
    const setup = await helperSetup(request('org-a', item.id));

    expect(setup?.instructions).toContain('"Blue chair"');
    expect(setup?.instructions).toContain('Oak legs, ships in 3 days');
    expect(setup?.audience).toBe('team');
    expect(setup).not.toHaveProperty('keyId');
  });

  it('has a setup in a member’s chat only for one who may view items', async () => {
    const item = await itemOf('org-d', 'Grey sofa', 'Linen');

    const inChat = (permissions: string[]) =>
      helperSetup({ ...request('org-d', item.id), userId: 'user-2', permissions });

    expect(await inChat([])).toBeNull();
    expect(await inChat([PERMISSIONS.view])).toMatchObject({ audience: 'team' });
  });

  it("has no setup for another organisation's item or a missing one", async () => {
    const item = await itemOf('org-b', 'Red lamp', '');

    expect(await helperSetup(request('org-a', item.id))).toBeNull();
    expect(await helperSetup(request('org-b', 'no-such-item'))).toBeNull();
  });

  it('asks core as the member who may view items, and refuses one who may not', async () => {
    const item = await itemOf('org-c', 'Green desk', 'Oak legs');

    await expect(
      clientAs('org-c', []).helper.ask({ id: item.id, text: 'Legs?' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(asked).toEqual([]);

    await expect(
      clientAs('org-c', [PERMISSIONS.view]).helper.ask({ id: item.id, text: 'Legs?' }),
    ).resolves.toEqual({ answer: 'Oak legs.' });
    expect(asked).toEqual([
      {
        path: `/core/v1/plugin-agents/helper/${item.id}/user-org-c/ask`,
        body: { forUserId: 'user-org-c', text: 'Legs?' },
      },
    ]);
  });
});

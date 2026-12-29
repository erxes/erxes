import { mcpServers, secrets } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';
import { beginApp, completeApp, useVault } from './vaultFixture';

describe('changing a connected app', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { vault, connect } = useVault(t);

  it('renames it and turns it off and on, and has no address or keys to change', async () => {
    const { id } = await connect(t.member(), 'gmail');
    const { updateMcpServer } = t.member().assistant;

    expect(await updateMcpServer({ id, name: 'Work mail', enabled: false })).toMatchObject({
      name: 'Work mail',
      status: 'disabled',
    });
    expect(await updateMcpServer({ id, enabled: true })).toMatchObject({
      name: 'Work mail',
      status: 'active',
    });

    await Promise.all(
      [
        { url: 'https://mcp.example.com/mcp' },
        { auth: 'none' as const },
        { bearerToken: 'x' },
        { headers: [{ name: 'X-One-Secret', value: 'x' }] },
      ].map((change) =>
        expect(updateMcpServer({ id, ...change })).rejects.toMatchObject({
          status: 400,
          code: 'INVALID_INPUT',
        }),
      ),
    );
  });

  it.each([200, 404, 500])(
    'removes it here though the service answers %i to ending its sign-in',
    async (status) => {
      const { id } = await connect(t.member(), 'gmail');
      const [row] = await adminDb().select().from(mcpServers).where(eq(mcpServers.id, id));
      const connection = vault().connections().at(-1)?.id;

      vault().setDeleteStatus(status);

      expect(await t.member().assistant.removeMcpServer({ id })).toEqual({ ok: true });
      expect(vault().seen.deleted.at(-1)).toBe(connection);
      expect((await t.member().assistant.mcpServers({})).data).toEqual([]);
      expect(
        await adminDb()
          .select({ id: secrets.id })
          .from(secrets)
          .where(eq(secrets.id, row?.secretId ?? '')),
      ).toEqual([]);
    },
  );

  it('checks a sign-in with the service, and asks for a new one once it is gone', async () => {
    const { id } = await connect(t.member(), 'gmail');
    const { syncMcpServer } = t.member().assistant;

    expect((await syncMcpServer({ id })).status).toBe('active');

    vault().setDown(true);
    await expect(syncMcpServer({ id })).rejects.toMatchObject({
      code: 'MCP_UNREACHABLE',
      message: 'the app service answered 503',
    });
    vault().setDown(false);

    vault().drop(vault().connections().at(-1)?.id ?? '');
    expect(await syncMcpServer({ id })).toMatchObject({
      status: 'needs_auth',
      lastError: 'The sign-in was removed: connect the app again',
    });
  });

  it('reconnects in place, so whoever used the connector keeps it', async () => {
    const first = await connect(t.owner(), 'gmail', { scope: 'org' });

    vault().drop(vault().connections().at(-1)?.id ?? '');
    await t.owner().assistant.syncMcpServer({ id: first.id });

    const { url, ticket } = await beginApp(t.owner(), 'gmail', {
      scope: 'org',
      reconnectId: first.id,
    });

    vault().answer(url, true);

    const again = await completeApp(t.owner(), ticket);

    expect(again).toMatchObject({ id: first.id, status: 'active', lastError: null });
    expect((await completeApp(t.owner(), ticket)).id).toBe(first.id);
    // A second account of an app that still works is a connector of its own.
    expect((await connect(t.owner(), 'gmail', { scope: 'org' })).slug).toBe('gmail_2');
    expect((await t.owner().assistant.mcpServers({})).data).toHaveLength(2);
  });

  /** Connects Gmail, signs it out at the service, and lets erxes find out. */
  const expired = async () => {
    const { id } = await connect(t.member(), 'gmail');

    vault().drop(vault().connections().at(-1)?.id ?? '');
    expect((await t.member().assistant.syncMcpServer({ id })).status).toBe('needs_auth');

    return id;
  };

  const statuses = async () =>
    Object.fromEntries(
      (await t.member().assistant.mcpServers({})).data.map(({ id, status }) => [id, status]),
    );

  it('reconnects the connector it is told to, not another of the same name', async () => {
    const first = await expired();
    const second = await expired();

    expect((await connect(t.member(), 'gmail', { reconnectId: second })).id).toBe(second);
    expect(await statuses()).toEqual({ [first]: 'needs_auth', [second]: 'active' });

    const added = await connect(t.member(), 'gmail');

    expect([first, second]).not.toContain(added.id);
    expect(await statuses()).toEqual({
      [first]: 'needs_auth',
      [second]: 'active',
      [added.id]: 'active',
    });
  });

  it('reconnects an app of a member who can hold no more', async () => {
    const id = await expired();

    await Promise.all(
      Array.from({ length: 9 }, (_, index) =>
        t.member().assistant.startAppConnect({ slug: 'ramp', name: `Ramp ${index}` }),
      ),
    );

    await expect(beginApp(t.member(), 'gmail')).rejects.toMatchObject({ code: 'LIMIT_EXCEEDED' });
    expect(await connect(t.member(), 'gmail', { reconnectId: id })).toMatchObject({
      id,
      status: 'active',
    });
  });

  it('reconnects only a connector of that app and owner that is still there', async () => {
    const missing = { status: 404, code: 'NOT_FOUND' };
    const id = await expired();
    const shared = await connect(t.owner(), 'gmail', { scope: 'org' });

    await expect(beginApp(t.member(), 'slack', { reconnectId: id })).rejects.toMatchObject(missing);
    await expect(beginApp(t.owner(), 'gmail', { reconnectId: id })).rejects.toMatchObject(missing);
    await expect(beginApp(t.member(), 'gmail', { reconnectId: shared.id })).rejects.toMatchObject(
      missing,
    );

    const { url, ticket } = await beginApp(t.member(), 'gmail', { reconnectId: id });

    await t.member().assistant.removeMcpServer({ id });
    vault().answer(url, true);

    const unused = vault().connections().at(-1)?.id;

    await expect(completeApp(t.member(), ticket)).rejects.toMatchObject(missing);
    expect(vault().seen.deleted.at(-1)).toBe(unused);
    expect(await statuses()).toEqual({ [shared.id]: 'active' });
  });

  it('keeps an app reconnected while a sync finds its old sign-in gone', async () => {
    const { id } = await connect(t.member(), 'gmail');

    vault().duringNextCheck(() => connect(t.member(), 'gmail', { reconnectId: id }));

    expect(await t.member().assistant.syncMcpServer({ id })).toMatchObject({
      status: 'active',
      lastError: null,
    });
  });

  it('keeps an app off that is turned off during a sync', async () => {
    const { id } = await connect(t.member(), 'gmail');

    vault().duringNextCheck(() => t.member().assistant.updateMcpServer({ id, enabled: false }));

    expect((await t.member().assistant.syncMcpServer({ id })).status).toBe('disabled');
  });

  it('leaves only an admin to change the organisation’s apps', async () => {
    const { id } = await connect(t.owner(), 'gmail', { scope: 'org' });
    const ended = vault().seen.deleted.length;

    await Promise.all(
      [
        t.member().assistant.updateMcpServer({ id, enabled: false }),
        t.member().assistant.syncMcpServer({ id }),
        t.member().assistant.removeMcpServer({ id }),
      ].map((change) => expect(change).rejects.toMatchObject({ status: 403 })),
    );
    await expect(t.other().assistant.removeMcpServer({ id })).rejects.toMatchObject({
      status: 404,
    });
    expect(vault().seen.deleted).toHaveLength(ended);
  });
});

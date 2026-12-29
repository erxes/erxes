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

    const { url, ticket } = await beginApp(t.owner(), 'gmail', { scope: 'org' });

    vault().answer(url, true);

    const again = await completeApp(t.owner(), ticket);

    expect(again).toMatchObject({ id: first.id, status: 'active', lastError: null });
    expect((await completeApp(t.owner(), ticket)).id).toBe(first.id);
    // A second account of an app that still works is a connector of its own.
    expect((await connect(t.owner(), 'gmail', { scope: 'org' })).slug).toBe('gmail_2');
    expect((await t.owner().assistant.mcpServers({})).data).toHaveLength(2);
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

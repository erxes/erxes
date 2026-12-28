import { pluginInstallations } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vite-plus/test';
import { rotatePluginSecret } from '~/modules/plugins/plugins.service';
import { adminDb, useTestDatabase } from './db';
import { pluginApi } from './pluginApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const grant = (grantedScopes: string[]) =>
  adminDb()
    .update(pluginInstallations)
    .set({ grantedScopes })
    .where(eq(pluginInstallations.plugin, 'tms'));

describe('events about team members', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** What happened to the member, oldest first: the action and the fields it names. */
  const about = async (id: string) => {
    const { data } = await t.owner().events.list({ type: 'core.user.*', limit: 100 });

    return data
      .filter((event) => event.entityId === id)
      .toReversed()
      .map(({ type, payload }) => ({ type, payload }));
  };

  it('publishes each change with the names of its fields, never their values', async () => {
    const owner = t.owner();
    const { id } = await owner.users.add({ fullName: 'Bat Dorj', phone: '99112233' });

    await owner.users.update({ id, phone: '88112233' });
    // Nothing changed, nothing said.
    await owner.users.update({ id, phone: '88112233' });
    await owner.users.disable({ id });
    await owner.users.enable({ id });

    const events = await about(id);

    expect(events.map(({ type }) => type)).toEqual([
      'core.user.created',
      'core.user.updated',
      'core.user.disabled',
      'core.user.enabled',
    ]);
    expect(events[1]?.payload).toEqual({ kind: 'member', changed: ['phone'] });
    expect(JSON.stringify(events)).not.toContain('88112233');

    const invited = await owner.users.invite({ email: 'new@member.test', role: 'member' });

    expect((await about(invited.id)).map(({ type }) => type)).toEqual(['core.user.created']);
  });

  it('reaches plugins that may read members, and no others', async () => {
    const api = await pluginApi(t.url(''), 'tms');

    onTestFinished(api.close);

    const secret = await rotatePluginSecret('tms');

    const token = async (org?: string) =>
      (
        await t.client().plugins.token({
          grant_type: 'client_credentials',
          client_id: 'tms',
          client_secret: secret,
          org,
        })
      ).access_token;

    await t.client(await token()).plugins.registerManifest({
      title: 'TMS',
      version: '1',
      api: { url: api.url },
      scopes: ['events:read', 'users:read'],
      subscriptions: ['core.user.*'],
    });
    await token(t.ids.org);

    await grant(['events:read']);
    await t.owner().users.add({ fullName: 'Unseen' });
    await settle();
    expect(api.received).toEqual([]);

    await grant(['users:read']);
    await t.owner().users.add({ fullName: 'Seen' });
    await settle();
    expect(api.received).toContainEqual({
      type: 'core.user.created',
      payload: { kind: 'member', changed: [] },
    });
  });
});

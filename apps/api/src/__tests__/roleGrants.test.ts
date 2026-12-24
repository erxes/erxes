import { runAs, users, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { agentCaller } from '~/modules/assistant/teamAgent';
import {
  assertAssignable,
  createRole,
  removeRole,
  updateRole,
} from '~/modules/roles/roles.service';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

describe('giving permissions to team members', () => {
  useTestDatabase();
  const t = useTwoOrgs();
  const view = 'contacts.view';
  const edit = 'contacts.edit';
  const beyond = { code: 'BEYOND_OWN_PERMISSIONS' };
  let reader: string;
  let editor: string;
  let lead: string;

  beforeAll(async () => {
    const owner = t.owner();
    reader = (await owner.roles.create({ name: 'Reader', permissions: [view] })).key;
    editor = (await owner.roles.create({ name: 'Editor', permissions: [view, edit] })).key;
    lead = (
      await owner.roles.create({
        name: 'Lead',
        permissions: [
          view,
          'assistant.manage',
          'team.invite',
          'team.manage',
          'team.view',
          'roles.manage',
        ],
      })
    ).key;
    await owner.users.update({ id: t.ids.member, role: lead });
  });

  it('assigns the member role to concurrent hires in the same organisation', async () => {
    const owner = t.owner();
    const hires = await Promise.all(['Billing', 'Shipping'].map((name) => teamAgent(owner, name)));

    for (const { userId } of hires) {
      await expect(owner.users.get({ id: userId })).resolves.toMatchObject({
        kind: 'agent',
        role: 'member',
      });
    }
  });

  it('lets a manager give every permission they have, and none they lack', async () => {
    const api = t.member();
    await expect(
      api.users.invite({ email: 'one@example.test', role: editor }),
    ).rejects.toMatchObject(beyond);
    const allowed = { email: 'two@example.test', role: reader };
    await expect(
      api.users.inviteMany({ entries: [allowed, { email: 'three@example.test', role: editor }] }),
    ).rejects.toMatchObject(beyond);
    await expect(api.users.invite(allowed)).resolves.toMatchObject({ role: reader });
    await expect(
      api.users.invite({ email: 'four@example.test', role: lead }),
    ).resolves.toMatchObject({ role: lead });
    await expect(api.users.add({ fullName: 'Test', role: editor })).rejects.toMatchObject(beyond);
    await expect(api.roles.create({ name: 'Wrong', permissions: [edit] })).rejects.toMatchObject(
      beyond,
    );
    await expect(
      api.roles.update({ key: reader, permissions: [view, edit] }),
    ).rejects.toMatchObject(beyond);
    await expect(api.roles.update({ key: editor, permissions: [] })).rejects.toMatchObject(beyond);
    await expect(api.roles.remove({ key: editor })).rejects.toMatchObject(beyond);
    await expect(api.roles.create({ name: 'Allowed', permissions: [view] })).resolves.toMatchObject(
      { permissions: [view] },
    );
  });

  it('applies the same assignment rules to a person and an AI employee', async () => {
    const owner = t.owner();
    const person = await owner.users.add({ fullName: 'Test Person', role: reader });

    const hire = (role: string) =>
      t.member().agents.create({
        name: 'Test employee',
        instructions: 'Read contacts.',
        inTeam: true,
        role,
      });

    const foreign = await t.other().roles.create({ name: 'Other team', permissions: [view] });
    await expect(hire(foreign.key)).rejects.toMatchObject({ code: 'ROLE_NOT_FOUND' });
    await expect(hire(editor)).rejects.toMatchObject(beyond);
    const employee = await hire(reader);

    if (!employee.userId) throw new Error('Missing employee');
    expect(employee.keyId).toBeNull();

    const peer = await t.member().roles.create({ name: 'Peer', permissions: [view] });

    for (const id of [person.id, employee.userId]) {
      await expect(t.member().users.update({ id, role: editor })).rejects.toMatchObject(beyond);
      await expect(t.member().users.update({ id, role: 'admin' })).rejects.toMatchObject(beyond);
      await expect(t.member().users.update({ id, role: peer.key })).resolves.toMatchObject({
        role: peer.key,
      });
    }

    await expect(owner.users.update({ id: employee.userId, role: 'owner' })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
    await expect(t.member().users.update({ id: t.ids.member, role: reader })).rejects.toMatchObject(
      { code: 'OWN_ROLE' },
    );
  });

  it('checks both the requesting member and employee when giving access', async () => {
    const employee = await teamAgent(t.owner(), 'Assistant');

    const assign = async (userId: string, role: string) => {
      const actor = await agentCaller(t.ids.org, employee.userId, userId);

      if (!actor) throw new Error('Missing employee');

      expect(actor.userId).toBe(employee.userId);
      expect(actor.key).toBeUndefined();
      expect(actor.apiKeyId).toBeUndefined();

      return runAs(actor, () => withOrg(t.ids.org, (tx) => assertAssignable(tx, role)));
    };

    await t.owner().users.update({ id: employee.userId, role: 'admin' });
    await expect(assign(t.ids.owner, editor)).resolves.toBeUndefined();
    await expect(assign(t.ids.member, reader)).resolves.toBeUndefined();
    await expect(assign(t.ids.member, editor)).rejects.toMatchObject(beyond);
    const actor = await agentCaller(t.ids.org, employee.userId, t.ids.member);
    expect(actor?.permissions).toContain(view);
    expect(actor?.permissions).not.toContain('integrations.manage');
    await t.owner().users.update({ id: employee.userId, role: reader });
    await expect(assign(t.ids.owner, reader)).resolves.toBeUndefined();
    await expect(assign(t.ids.owner, editor)).rejects.toMatchObject(beyond);
  });

  it('refuses someone disabled or demoted after their request started', async () => {
    const { id } = await t.owner().users.invite({
      email: 'leaving@example.test',
      role: editor,
      password: 'Test-pass-12345',
    });

    const employee = await teamAgent(t.owner(), 'Helper');
    await t.owner().users.update({ id: employee.userId, role: 'admin' });
    const acting = await agentCaller(t.ids.org, employee.userId, id);

    if (!acting) throw new Error('Missing employee');

    // Who they were when the request came in, on their own and through an employee.
    const own = { type: 'user' as const, userId: id, role: editor, permissions: [view, edit] };
    const spare = await t.owner().roles.create({ name: 'Spare', permissions: [view, edit] });

    const attempts = [own, acting].flatMap((before) =>
      [
        () => withOrg(t.ids.org, (tx) => assertAssignable(tx, editor)),
        () => withOrg(t.ids.org, () => createRole({ name: 'Late', permissions: [edit] })),
        () => withOrg(t.ids.org, () => updateRole(spare.key, { permissions: [view, edit] })),
        () => withOrg(t.ids.org, () => removeRole(spare.key)),
      ].map((attempt) => () => runAs<Promise<unknown>>(before, attempt)),
    );

    const refusals = () =>
      Promise.all(
        attempts.map((attempt) =>
          attempt().then(
            () => 'allowed',
            (error: unknown) => z.object({ code: z.string() }).parse(error).code,
          ),
        ),
      );

    await adminDb().update(users).set({ role: reader }).where(eq(users.id, id));
    expect(new Set(await refusals())).toEqual(new Set([beyond.code]));
    await adminDb().update(users).set({ role: editor, status: 'disabled' }).where(eq(users.id, id));
    expect(new Set(await refusals())).toEqual(new Set(['UNAUTHORIZED']));
    await adminDb().update(users).set({ status: 'active' }).where(eq(users.id, id));
    await expect(attempts[0]?.()).resolves.toBeUndefined();
    await expect(attempts[4]?.()).resolves.toBeUndefined();
  });

  it('lets a role with every permission give Admin but not owner-only actions', async () => {
    const owner = t.owner();
    const all = await owner.roles.create({ name: 'All', permissions: ['*'] });

    const person = await owner.users.invite({
      email: 'all@example.test',
      role: all.key,
      password: 'Test-pass-12345',
    });

    const api = t.client({ user: person.id, org: t.ids.org });
    await expect(
      api.users.invite({ email: 'other@example.test', role: 'admin' }),
    ).resolves.toMatchObject({ role: 'admin' });
    await expect(
      api.roles.create({ name: 'Plugins', permissions: ['plugins.manage'] }),
    ).rejects.toMatchObject({ code: 'OWNER_ONLY_PERMISSION' });
  });
});

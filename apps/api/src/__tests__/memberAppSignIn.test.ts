import { newId, pluginInstallations, users } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { hashPassword } from '~/lib/crypto';
import { inOrder } from '~/lib/sequence';
import { codeAt, currentStep } from '~/modules/auth/totp';
import { adminDb, useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const APP = 'app-pass-1';
const ERXES = 'Erxes-pass-1';

describe("a plugin's app signing members in", { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const grant = (grantedScopes: string[]) =>
    adminDb()
      .update(pluginInstallations)
      .set({ grantedScopes })
      .where(and(eq(pluginInstallations.orgId, t.ids.org), eq(pluginInstallations.plugin, 'hr')));

  const app = () => t.hr().plugins;

  const outcome = async (userId: string, password: string) =>
    (await app().checkMemberPassword({ userId, password })).outcome;

  /** A member of the first organisation; `erxesPassword` makes them one who signs in to erxes. */
  const member = async (name: string, erxesPassword?: string) => {
    const id = newId();

    await adminDb()
      .insert(users)
      .values({
        id,
        orgId: t.ids.org,
        email: `${name}@app.test`,
        fullName: name,
        role: 'member',
        status: 'active',
        canSignIn: Boolean(erxesPassword),
        passwordHash: erxesPassword ? await hashPassword(erxesPassword) : null,
      });

    return id;
  };

  const signInToErxes = (name: string, password: string) => {
    const browser = t.browser();

    return browser.api.auth
      .signIn({ email: `${name}@app.test`, password, subdomain: 'acme' })
      .then((answer) => ({ answer, api: browser.api }));
  };

  beforeAll(() => grant(['users:write', 'users:app_sign_in']));

  it('needs users:app_sign_in, and reaches only its own organisation', async () => {
    await grant(['users:write']);
    await expect(app().memberSignIn({ userId: t.ids.member })).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      app().setMemberPassword({ userId: t.ids.member, password: APP }),
    ).rejects.toMatchObject({ status: 403 });
    await grant(['users:write', 'users:app_sign_in']);

    await expect(app().memberSignIn({ userId: t.ids.otherOwner })).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      app().checkMemberPassword({ userId: t.ids.otherOwner, password: APP }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('opens the app, never erxes, with a password the plugin set', async () => {
    const id = await member('driver');

    expect(await outcome(id, APP)).toBe('no_password');
    await expect(app().setMemberPassword({ userId: id, password: APP })).resolves.toMatchObject({
      active: true,
      erxesPassword: false,
    });
    expect(await outcome(id, APP)).toBe('ok');
    expect(await outcome(id, 'other-pass-1')).toBe('wrong');
    await expect(
      app().setMemberPassword({ userId: id, password: 'Other-1234', currentPassword: 'nope' }),
    ).resolves.toMatchObject({ outcome: 'wrong' });
    expect(await outcome(id, APP)).toBe('ok');
    await expect(signInToErxes('driver', APP)).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });

    // Invited to erxes later: the app password still opens only the app, until they choose their own.
    await t.owner().users.allowSignIn({ id });
    expect(await outcome(id, APP)).toBe('ok');
    await t.owner().users.disable({ id });
    expect(await outcome(id, APP)).toBe('off');
    expect((await t.owner().users.enable({ id })).status).toBe('invited');
    await expect(signInToErxes('driver', APP)).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });

    await t.owner().users.setPassword({ id, password: ERXES });
    expect(await outcome(id, APP)).toBe('wrong');
    expect(await outcome(id, ERXES)).toBe('ok');

    // Off erxes again, they keep the app with the password they know.
    await t.owner().users.stopSignIn({ id });
    expect(await outcome(id, ERXES)).toBe('ok');
    await expect(signInToErxes('driver', ERXES)).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
  });

  it('never lets a plugin set an erxes password, only the member who knows it', async () => {
    const id = await member('manager', ERXES);
    const before = await app().memberSignIn({ userId: id });

    await expect(app().setMemberPassword({ userId: id, password: APP })).rejects.toMatchObject({
      status: 403,
      code: 'NOT_ALLOWED',
    });
    await expect(
      app().setMemberPassword({ userId: id, password: 'New-pass-22', currentPassword: 'nope' }),
    ).resolves.toMatchObject({ outcome: 'wrong' });
    await expect(
      app().setMemberPassword({ userId: id, password: 'all-lower-1', currentPassword: ERXES }),
    ).rejects.toMatchObject({ code: 'NOT_ALLOWED' });

    const after = await app().setMemberPassword({
      userId: id,
      password: 'New-pass-22',
      currentPassword: ERXES,
    });

    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    expect(await outcome(id, 'New-pass-22')).toBe('ok');
    await expect(signInToErxes('manager', 'New-pass-22')).resolves.toBeDefined();
    await expect(app().sendMemberPasswordReset({ userId: id })).resolves.toEqual({ ok: true });
  });

  it('asks for the two-factor code typed after the password, each code once', async () => {
    const id = await member('careful', ERXES);
    const { api } = await signInToErxes('careful', ERXES);
    const { secret } = await api.auth.twoFactorSetup({});

    await api.auth.twoFactorEnable({ code: codeAt(secret, currentStep() - 1) });

    const code = codeAt(secret, currentStep());

    expect(await outcome(id, ERXES)).toBe('needs_code');
    // Changing it needs the code as well.
    await expect(
      app().setMemberPassword({ userId: id, password: 'New-pass-22', currentPassword: ERXES }),
    ).resolves.toMatchObject({ outcome: 'needs_code' });
    expect(await outcome(id, `${ERXES}${code}`)).toBe('ok');
    expect(await outcome(id, `${ERXES}${code}`)).toBe('wrong');
  });

  it('never takes an app password for someone who manages the team', async () => {
    const id = await member('chief');

    await app().setMemberPassword({ userId: id, password: APP });

    for (const role of ['admin', 'owner']) {
      await adminDb().update(users).set({ role }).where(eq(users.id, id));
      await expect(app().memberSignIn({ userId: id })).resolves.toMatchObject({
        managesTeam: true,
        erxesPassword: false,
      });
      await expect(
        app().setMemberPassword({ userId: id, password: 'Taken-over-1' }),
      ).rejects.toMatchObject({ code: 'NOT_ALLOWED' });
      // Nor does one they had before they managed it open the app.
      expect(await outcome(id, APP)).toBe('no_password');
    }
  });

  it('counts guesses at the current password toward the same lock', async () => {
    const id = await member('oracle', ERXES);

    await inOrder(Array.from({ length: 10 }), async () => {
      await expect(
        app().setMemberPassword({ userId: id, password: 'New-pass-22', currentPassword: 'guess' }),
      ).resolves.toMatchObject({ outcome: 'wrong' });
    });
    await expect(
      app().setMemberPassword({ userId: id, password: 'New-pass-22', currentPassword: ERXES }),
    ).resolves.toMatchObject({ outcome: 'wrong' });
    await expect(signInToErxes('oracle', ERXES)).rejects.toMatchObject({
      code: 'TOO_MANY_ATTEMPTS',
    });
  });

  it('locks after 10 wrong tries, for erxes too', async () => {
    const id = await member('guessed', ERXES);

    await inOrder(Array.from({ length: 10 }), async () => {
      expect(await outcome(id, 'guess-guess')).toBe('wrong');
    });
    expect(await outcome(id, ERXES)).toBe('wrong');
    await expect(signInToErxes('guessed', ERXES)).rejects.toMatchObject({
      code: 'TOO_MANY_ATTEMPTS',
    });
  });

  it('keeps the name, phone and employee id of members who sign in, and nothing else', async () => {
    const id = await member('shared', ERXES);

    await expect(
      t.hr().users.update({ id, firstName: 'Bat', phone: '99112233', employeeId: 'E-7' }),
    ).resolves.toMatchObject({ firstName: 'Bat', phone: '99112233', employeeId: 'E-7' });
    await expect(t.hr().users.update({ id, email: 'taken-over@app.test' })).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
    });
    await expect(t.hr().users.disable({ id })).rejects.toMatchObject({ code: 'NOT_ALLOWED' });

    await grant(['users:write']);
    await expect(t.hr().users.update({ id, firstName: 'No' })).rejects.toMatchObject({
      code: 'NOT_ALLOWED',
    });
    await grant(['users:write', 'users:app_sign_in']);
  });
});

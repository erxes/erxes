import { type AppSignInOutcome, type coreContract, NewPassword } from '@erxes/core-contract';
import { caller, db, organizations, users } from '@erxes/core-db';
import type { InferContractRouterInputs } from '@orpc/contract';
import { and, eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { hashPassword, verifyPassword } from '~/lib/crypto';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { sendResetLink } from '~/modules/auth/passwordReset.service';
import { lockedOut, spendCode } from '~/modules/auth/twoFactor.service';
import { allowedTo, findUser, type UserRow } from '~/modules/users/userRows';

type Inputs = InferContractRouterInputs<typeof coreContract>['plugins'];

/** The person on the team a plugin's app signs in, their row locked. */
const appMember = async (userId: string) => {
  const member = await findUser(db(), userId, true);

  if (member.kind !== 'member' || member.isSupport) {
    throw fail('NOT_FOUND', 'No team member has this id');
  }

  return member;
};

/** Only their own erxes password opens an app for them: whoever runs HR could give out any other. */
const managesTeam = async (member: UserRow) => {
  const [manager] = await db()
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, member.id), allowedTo(db(), 'team.manage')));

  return manager !== undefined;
};

const signInOf = async (member: UserRow) => ({
  active: member.status !== 'disabled',
  erxesPassword: member.passwordHash !== null,
  managesTeam: await managesTeam(member),
  sessionVersion: member.sessionVersion,
});

export const memberSignIn = async (userId: string) => signInOf(await appMember(userId));

/** The password alone, or with two-factor on the password and then the 6-digit code. */
const outcomeOf = async (member: UserRow, password: string): Promise<AppSignInOutcome> => {
  const stored =
    member.passwordHash ?? ((await managesTeam(member)) ? null : member.appPasswordHash);

  if (!stored) return 'no_password';

  if (await lockedOut(db(), member.id)) return 'wrong';

  const twoFactor = member.passwordHash !== null && member.totpEnabledAt !== null;

  if (await verifyPassword(password, stored)) return twoFactor ? 'needs_code' : 'ok';

  const [, typed, code] = /^(.+?)\s?(\d{6})$/s.exec(password) ?? [];

  return twoFactor &&
    typed &&
    code &&
    (await verifyPassword(typed, stored)) &&
    (await spendCode(db(), member, code))
    ? 'ok'
    : 'wrong';
};

/** Checks the password and logs the try: a wrong one counts toward the lockout web sign-in shares. */
const tryPassword = async (member: UserRow, password: string): Promise<AppSignInOutcome> => {
  const right = await outcomeOf(member, password);
  const outcome = right === 'ok' && member.status === 'disabled' ? 'off' : right;

  if (outcome === 'ok' || outcome === 'wrong' || outcome === 'off') {
    await recordAudit(db(), {
      action: outcome === 'ok' ? 'auth.signed_in' : 'auth.sign_in_failed',
      targetType: 'user',
      targetId: member.id,
      targetLabel: member.email ?? member.fullName ?? member.id,
      metadata: {
        app: caller('plugin').plugin,
        ...(outcome === 'wrong' && { reason: 'wrong password' }),
        ...(outcome === 'off' && { reason: 'disabled' }),
      },
    });
  }

  return outcome;
};

/** Whether `password` is the member's, for the calling plugin's app. Answered, never thrown, so a wrong try commits. */
export const checkMemberPassword = async (input: Inputs['checkMemberPassword']) => {
  const member = await appMember(input.userId);
  const outcome = await tryPassword(member, input.password);

  return { ...(await signInOf(member)), outcome };
};

/** An erxes password follows erxes's rules and only changes for whoever knows the current one. */
const assertOwnChange = (input: Inputs['setMemberPassword']) => {
  if (!input.currentPassword) {
    throw fail('NOT_ALLOWED', 'They have an erxes password: only they change it');
  }

  const checked = NewPassword.safeParse(input.password);

  if (!checked.success) {
    throw fail('NOT_ALLOWED', checked.error.issues[0]?.message ?? 'Choose another password');
  }
};

export const setMemberPassword = async (input: Inputs['setMemberPassword']) => {
  const member = await appMember(input.userId);
  const stored = member.passwordHash;
  const before = await signInOf(member);

  if (stored) assertOwnChange(input);
  else if (before.managesTeam) {
    throw fail(
      'NOT_ALLOWED',
      'They manage the team: only an erxes password opens the app for them',
    );
  }

  const outcome =
    input.currentPassword === undefined ? 'ok' : await tryPassword(member, input.currentPassword);

  if (outcome !== 'ok') return { ...before, outcome };

  const hash = await hashPassword(input.password);

  const row = oneRow(
    await db()
      .update(users)
      .set({
        ...(stored
          ? { passwordHash: hash, sessionVersion: sql`${users.sessionVersion} + 1` }
          : { appPasswordHash: hash }),
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, member.id))
      .returning(),
  );

  await recordAudit(db(), {
    action: stored ? 'auth.password_changed' : 'user.password_set',
    targetType: 'user',
    targetId: member.id,
    targetLabel: member.email ?? member.fullName ?? member.id,
    metadata: { app: caller('plugin').plugin },
  });

  return { ...(await signInOf(row)), outcome };
};

export const sendMemberPasswordReset = async (userId: string) => {
  const { id, orgId, role, email, status, passwordHash } = await appMember(userId);

  if (email && passwordHash && status === 'active') {
    const organization = oneRow(
      await db().select({ name: organizations.name }).from(organizations).limit(1),
    );

    await sendResetLink(
      db(),
      { id, orgId, role, email, organization: organization.name },
      caller('plugin').plugin,
    );
  }

  return { ok: true as const };
};

import { auditLogs, caller, type Db, runAs, users, withOrg } from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { signJwt, verifyJwt } from '~/lib/signing';
import { recordAudit } from '~/modules/audit/audit.service';
import { readSecret, saveSecret } from '~/modules/secrets/vault';
import { randomToken, sha256, verifyPassword } from '~/lib/crypto';
import type { coreContract } from '@erxes/core-contract';
import type { InferContractRouterInputs } from '@orpc/contract';
import { z } from 'zod';
import { asMember } from './account.service';
import { matchStep, newTotpSecret, otpauthUri } from './totp';

const CHALLENGE_TYP = 'erxes-2fa-challenge+jwt';

const ChallengeClaims = z.object({
  org: z.string(),
  sub: z.string(),
  /** The organisation they switched from, for the audit log; none after a password. */
  from: z.string().optional(),
  /** The role the switch was allowed for: one changed since signs in with the password. */
  role: z.string().optional(),
});

const hashCode = (code: string) => sha256(code.replace(/[\s-]/g, '').toLowerCase());

const newRecoveryCodes = () =>
  Array.from({ length: 10 }, () => {
    const raw = randomToken(5, 'hex');

    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });

/** The signed-in member's row. */
const findMember = async (client: Db) => {
  const [row] = await client
    .select()
    .from(users)
    .where(eq(users.id, caller('user').userId))
    .limit(1);

  if (!row) throw fail('UNAUTHORIZED', 'Sign in to continue');

  return row;
};

const needPassword = async (client: Db, password: string) => {
  const member = await findMember(client);

  if (!(await verifyPassword(password, member.passwordHash))) {
    throw fail('WRONG_PASSWORD', 'The password is not right');
  }

  return member;
};

/** A new secret for the app (not active until confirmed with a code). */
export const setupTwoFactor = async (client: Db) => {
  const member = await findMember(client);

  if (member.totpEnabledAt) throw fail('ALREADY_ENABLED', 'Two-factor sign-in is already on');

  const secret = newTotpSecret();

  await client
    .update(users)
    .set({
      totpPendingSecretId: await saveSecret(client, secret, member.totpPendingSecretId),
      updatedAt: sql`now()`,
    })
    .where(eq(users.id, member.id));

  return { secret, uri: otpauthUri(secret, member.email ?? member.id) };
};

export const enableTwoFactor = async (client: Db, code: string) => {
  const member = await findMember(client);

  if (!member.totpPendingSecretId) throw fail('NOT_SET_UP', 'Start the setup first');

  const secret = await readSecret(client, member.totpPendingSecretId);
  const step = matchStep(secret, code);

  if (step === null)
    throw fail('WRONG_CODE', "That code doesn't match: check the app and the phone's clock");

  const recoveryCodes = newRecoveryCodes();

  await client
    .update(users)
    .set({
      totpSecretId: member.totpPendingSecretId,
      totpPendingSecretId: null,
      totpEnabledAt: sql`now()`,
      totpLastStep: step,
      recoveryCodes: recoveryCodes.map(hashCode),
      // Other sessions sign in again, with the second step.
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: sql`now()`,
    })
    .where(eq(users.id, member.id));
  await recordAudit(client, {
    action: 'auth.two_factor_enabled',
    targetType: 'user',
    targetId: member.id,
    targetLabel: member.email,
  });

  return { recoveryCodes };
};

export const disableTwoFactor = async (client: Db, password: string) => {
  const member = await needPassword(client, password);

  await client
    .update(users)
    .set({
      totpSecretId: null,
      totpPendingSecretId: null,
      totpEnabledAt: null,
      totpLastStep: null,
      recoveryCodes: null,
      updatedAt: sql`now()`,
    })
    .where(eq(users.id, member.id));
  await recordAudit(client, {
    action: 'auth.two_factor_disabled',
    targetType: 'user',
    targetId: member.id,
    targetLabel: member.email,
  });

  return { ok: true as const };
};

export const regenerateRecoveryCodes = async (client: Db, password: string) => {
  const member = await needPassword(client, password);

  if (!member.totpEnabledAt) throw fail('NOT_ENABLED', 'Two-factor sign-in is off');

  const recoveryCodes = newRecoveryCodes();

  await client
    .update(users)
    .set({ recoveryCodes: recoveryCodes.map(hashCode), updatedAt: sql`now()` })
    .where(eq(users.id, member.id));
  await recordAudit(client, {
    action: 'auth.recovery_codes_renewed',
    targetType: 'user',
    targetId: member.id,
  });

  return { recoveryCodes };
};

/** After a correct password, or a switch: a 5-minute challenge instead of a session. */
export const twoFactorChallenge = (
  orgId: string,
  userId: string,
  switched?: { from: string; role: string },
) =>
  signJwt(
    { org: orgId, ...switched },
    { typ: CHALLENGE_TYP, audience: 'erxes-core', subject: userId, expiresInSeconds: 300 },
  );

/** Spends a member's authenticator code: false when it is wrong or was used. Lock their row first. */
export const spendCode = async (tx: Db, member: typeof users.$inferSelect, code: string) => {
  const step = member.totpSecretId
    ? matchStep(await readSecret(tx, member.totpSecretId), code)
    : null;

  if (step === null || (member.totpLastStep !== null && step <= member.totpLastStep)) return false;

  await tx.update(users).set({ totpLastStep: step }).where(eq(users.id, member.id));

  return true;
};

/**
 * The second step: an authenticator code (each works once) or a recovery
 * code (each works once). Failures count toward the sign-in lockout.
 */
export const completeTwoFactor = async (
  input: InferContractRouterInputs<typeof coreContract>['auth']['signInTwoFactor'],
) => {
  const challenge = await verifyJwt(input.challenge, ChallengeClaims, {
    typ: CHALLENGE_TYP,
    audience: 'erxes-core',
  }).catch(() => null);

  if (!challenge) {
    throw fail('CHALLENGE_EXPIRED', 'Sign in again: the second step took too long');
  }

  const { org: orgId, sub: userId } = challenge;

  // The password step's lockout covers this step too, so a challenge can't be guessed at.
  await assertNotLockedOut(orgId, userId);

  const outcome = await withOrg(orgId, async (tx) => {
    // One second step at a time per member: a code can't be used twice in a race.
    const [member] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .for('update')
      .limit(1);

    if (!member || member.status !== 'active' || !member.totpSecretId)
      throw fail('UNAUTHORIZED', 'Sign in to continue');

    if (challenge.role && challenge.role !== member.role)
      throw fail('CHALLENGE_EXPIRED', 'Sign in again: your role here has changed');

    if (input.code) {
      if (!(await spendCode(tx, member, input.code))) {
        return { wrong: 'two-factor code', member } as const;
      }
    } else {
      const hashed = hashCode(input.recoveryCode ?? '');

      if (!member.recoveryCodes?.includes(hashed)) {
        return { wrong: 'recovery code', member } as const;
      }

      const left = member.recoveryCodes.filter((code) => code !== hashed);

      await tx.update(users).set({ recoveryCodes: left }).where(eq(users.id, userId));
      await runAs(asMember(member), () =>
        recordAudit(tx, {
          action: 'auth.recovery_code_used',
          targetType: 'user',
          targetId: userId,
          metadata: { left: left.length },
        }),
      );
    }

    return { wrong: null };
  });

  if (outcome.wrong) {
    const { member } = outcome;

    // Its own transaction, committed before the answer, so failures reach the lockout.
    await withOrg(orgId, (tx) =>
      runAs(asMember(member), () =>
        recordAudit(tx, {
          action: 'auth.sign_in_failed',
          targetType: 'user',
          targetId: userId,
          targetLabel: member.email,
          metadata: { reason: `wrong ${outcome.wrong}` },
        }),
      ),
    );

    throw fail('WRONG_CODE', `That ${outcome.wrong} doesn't match`);
  }

  return { orgId, userId, from: challenge.from };
};

/** Lockout per account, across replicas: 10 failed sign-in steps in 15 minutes. */
export const lockedOut = async (tx: Db, userId: string) => {
  const [recent] = await tx
    .select({ failures: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.targetId, userId),
        eq(auditLogs.action, 'auth.sign_in_failed'),
        sql`${auditLogs.createdAt} > now() - interval '15 minutes'`,
      ),
    );

  return (recent?.failures ?? 0) >= 10;
};

export const assertNotLockedOut = async (orgId: string, userId: string) => {
  if (await withOrg(orgId, (tx) => lockedOut(tx, userId))) {
    throw fail(
      'TOO_MANY_ATTEMPTS',
      'Too many failed sign-ins for this account: try again in 15 minutes',
    );
  }
};

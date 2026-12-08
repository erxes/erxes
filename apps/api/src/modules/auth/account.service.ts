import type { coreContract } from '@erxes/core-contract';
import { auditLogs, type Caller, caller, db, users } from '@erxes/core-db';
import type { InferContractRouterInputs } from '@orpc/contract';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { hashPassword, verifyPassword } from '~/lib/crypto';

/**
 * The member a sign-in flow found, as the caller of what it records for them
 * (`runAs(asMember(user), ...)`). They hold no permissions until the session
 * they get at the end of the flow.
 */
export const asMember = (user: { id: string; role: string }): Caller => ({
  type: 'user',
  userId: user.id,
  role: user.role,
  permissions: [],
});

/**
 * A member changes their own password, proving they know the current one.
 * One who has none yet (a SaaS owner, signed in from erxes.io) sets their
 * first one: being signed in is enough, there is no password to prove.
 * (Managers set others' passwords with `users.setPassword`.)
 */
export const changeOwnPassword = async (input: {
  currentPassword?: string;
  newPassword: string;
}) => {
  const { userId, support } = caller('user');

  // A password would let erxes support in after the visit.
  if (support) throw fail('NOT_ALLOWED', 'erxes support signs in only through erxes.io');

  const [user] = await db()
    .select({ email: users.email, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  // No password yet: nothing to prove.
  const first = user?.passwordHash === null;

  if (
    !user ||
    (!first && !(await verifyPassword(input.currentPassword ?? '', user.passwordHash)))
  ) {
    throw fail('WRONG_PASSWORD', 'The current password is not right');
  }

  if (input.currentPassword === input.newPassword && !first) {
    throw fail('SAME_PASSWORD', 'Choose a password different from the current one');
  }

  const passwordHash = await hashPassword(input.newPassword);

  const tx = db();

  const changed = await tx
    .update(users)
    .set({
      passwordHash,
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: sql`now()`,
    })
    .where(first ? and(eq(users.id, userId), isNull(users.passwordHash)) : eq(users.id, userId))
    .returning({ id: users.id });

  // Another request set a first password meanwhile: that one stays.
  if (!changed.length) throw fail('WRONG_PASSWORD', 'The current password is not right');

  await recordAudit(tx, {
    action: first ? 'auth.password_set' : 'auth.password_changed',
    targetType: 'user',
    targetId: userId,
    targetLabel: user.email,
  });

  // Every other session ends; the caller re-issues this browser's.
  return { ok: true as const };
};

/** Ends every session of the member, on every device (this one included). */
export const signOutEverywhere = async () => {
  const { userId } = caller('user');
  const tx = db();

  await tx
    .update(users)
    .set({ sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: sql`now()` })
    .where(eq(users.id, userId));
  await recordAudit(tx, {
    action: 'auth.signed_out_everywhere',
    targetType: 'user',
    targetId: userId,
  });

  return { ok: true as const };
};

/** The member's current session version (to sign a session that survives a change). */
export const sessionVersionOf = async (userId: string) => {
  const [row] = await db()
    .select({ sessionVersion: users.sessionVersion })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return row?.sessionVersion ?? 1;
};

/** The member's last sign-ins and failed attempts, from the audit log. */
export const mySignIns = async () => {
  const rows = await db()
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      ip: auditLogs.ip,
      userAgent: auditLogs.userAgent,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.targetType, 'user'),
        eq(auditLogs.targetId, caller('user').userId),
        inArray(auditLogs.action, ['auth.signed_in', 'auth.sign_in_failed']),
      ),
    )
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(15);

  return {
    data: rows.map((row) => ({ ...row, success: row.action === 'auth.signed_in' })),
  };
};

/** The member's appearance choices: the fields sent replace the saved ones, the rest stay. */
export const updateAppearance = async (
  input: InferContractRouterInputs<typeof coreContract>['auth']['updateAppearance'],
) => {
  const [row] = await db()
    .update(users)
    .set({ appearance: sql`${users.appearance} || ${JSON.stringify(input)}::jsonb` })
    .where(eq(users.id, caller('user').userId))
    .returning({ appearance: users.appearance });

  if (!row) throw fail('UNAUTHORIZED', 'Sign in to continue');

  return row.appearance;
};

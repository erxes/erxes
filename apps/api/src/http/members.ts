import { type Caller, roles, users, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { actsNow } from '~/modules/supportAccess/onVisit';

/** A member with their role's permissions, read on every request (erxes support while visiting). */
export const memberRow = async (orgId: string, userId: string) => {
  const [user] = await withOrg(orgId, (tx) =>
    tx
      .select({
        id: users.id,
        kind: users.kind,
        role: users.role,
        status: users.status,
        canSignIn: users.canSignIn,
        sessionVersion: users.sessionVersion,
        permissions: roles.permissions,
        isSupport: users.isSupport,
      })
      .from(users)
      .innerJoin(roles, and(eq(roles.orgId, users.orgId), eq(roles.key, users.role)))
      .where(and(eq(users.id, userId), actsNow(tx)))
      .limit(1),
  );

  return user;
};

type MemberRow = NonNullable<Awaited<ReturnType<typeof memberRow>>>;

export const callerOfRow = (user: MemberRow) =>
  ({
    type: 'user',
    userId: user.id,
    role: user.role,
    permissions: user.permissions,
    ...(user.isSupport ? { support: true } : {}),
  }) satisfies Caller;

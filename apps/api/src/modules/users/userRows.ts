import { caller, type Db, roles, runAs, users } from '@erxes/core-db';
import { OWNER_ONLY_PERMISSIONS } from '@erxes/core-contract';
import { and, arrayOverlaps, count, eq, exists, inArray, ne, or } from 'drizzle-orm';
import { can } from '~/http/access';
import { fail, notFound } from '~/http/errors';
import { lockOrganization } from '~/lib/locks';

export type UserRow = typeof users.$inferSelect;

/**
 * Changing someone else on the team needs `team.manage` (the policy lets any
 * member edit their own profile). Read under `lockTeam`, so a manager demoted
 * a moment ago is already refused.
 */
export const assertTeamManager = () => {
  if (!can(caller('user'), 'team.manage')) {
    throw fail('NOT_ALLOWED', "Your role doesn't allow this", {
      permission: 'team.manage',
    });
  }
};

/**
 * Team changes run one at a time per organisation (a lock on its row), and
 * `fn` runs as the caller with their role read again inside: two owners
 * demoting each other at the same moment can't both win and leave nobody in
 * charge. For an employee acting for a member, both are read again.
 */
export const lockTeam = async <T>(tx: Db, fn: () => Promise<T>) => {
  await lockOrganization(tx);

  const me = caller('user');
  const ids = [...new Set([me.userId, me.onBehalfOf?.userId ?? me.userId])];

  const rows = await tx
    .select({ id: users.id, role: users.role, permissions: roles.permissions })
    .from(users)
    .innerJoin(roles, and(eq(roles.orgId, users.orgId), eq(roles.key, users.role)))
    .where(and(inArray(users.id, ids), eq(users.status, 'active')));

  const row = rows.find(({ id }) => id === me.userId);

  if (!row || rows.length !== ids.length) {
    throw fail('UNAUTHORIZED', 'Sign in to continue');
  }

  // A fresh role must not discard the requester's or an external key's limits.
  if (me.key || me.onBehalfOf) {
    const permissions = me.permissions.filter((action) => rows.every((one) => can(one, action)));

    return runAs({ ...me, permissions }, fn);
  }

  return runAs({ ...me, role: row.role, permissions: row.permissions }, fn);
};

export const findUser = async (client: Db, id: string, lock = false) => {
  const query = client.select().from(users).where(eq(users.id, id)).limit(1);

  const [row] = lock ? await query.for('update') : await query;

  if (!row) {
    throw notFound('Team member');
  }

  return row;
};

/**
 * The members whose role allows `action`, decided as `can` does: owners may do
 * everything, `*` covers every action that isn't owner-only. erxes support is
 * never among them: they visit, nobody routes work to them.
 */
export const allowedTo = (client: Db, action: string) => {
  const isOwner = eq(users.role, 'owner');
  const onTeam = eq(users.isSupport, false);

  if (OWNER_ONLY_PERMISSIONS.includes(action)) {
    return and(onTeam, isOwner);
  }

  const granted = client
    .select({ key: roles.key })
    .from(roles)
    .where(
      and(
        eq(roles.orgId, users.orgId),
        eq(roles.key, users.role),
        arrayOverlaps(roles.permissions, [action, '*']),
      ),
    );

  return and(onTeam, or(isOwner, exists(granted)));
};

/** Other active owners on the team besides `exceptId` (an organisation always keeps one). */
export const otherActiveOwners = async (client: Db, exceptId: string) => {
  const [result] = await client
    .select({ total: count() })
    .from(users)
    .where(
      and(
        eq(users.role, 'owner'),
        eq(users.status, 'active'),
        eq(users.isSupport, false),
        ne(users.id, exceptId),
      ),
    );

  return result?.total ?? 0;
};

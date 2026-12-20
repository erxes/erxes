import { caller, type Db, roles, runAs, users } from '@erxes/core-db';
import { OWNER_ONLY_PERMISSIONS } from '@erxes/core-contract';
import { and, arrayOverlaps, count, eq, exists, ne, or } from 'drizzle-orm';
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
 * charge.
 */
export const lockTeam = async <T>(tx: Db, fn: () => Promise<T>) => {
  await lockOrganization(tx);

  const me = caller('user');

  const [row] = await tx
    .select({ role: users.role, status: users.status, permissions: roles.permissions })
    .from(users)
    .innerJoin(roles, and(eq(roles.orgId, users.orgId), eq(roles.key, users.role)))
    .where(eq(users.id, me.userId))
    .limit(1);

  if (!row || row.status !== 'active') {
    throw fail('UNAUTHORIZED', 'Sign in to continue');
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

const signsIn = () =>
  and(eq(users.status, 'active'), eq(users.canSignIn, true), eq(users.kind, 'member'));

const activeMembersAllowed = async (client: Db, action: string) =>
  (
    await client
      .select({ id: users.id })
      .from(users)
      .where(and(allowedTo(client, action), signsIn()))
  ).map((row) => row.id);

export const activeOrAllowed = async (client: Db, userId: string | null, action: string) => {
  const [active] = userId
    ? await client
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, userId), signsIn()))
    : [];

  return active ? [active.id] : activeMembersAllowed(client, action);
};

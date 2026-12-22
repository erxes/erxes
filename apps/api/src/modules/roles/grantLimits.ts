import { caller, type Db, roles, users } from '@erxes/core-db';
import { and, eq, inArray } from 'drizzle-orm';
import { can } from '~/http/access';
import { lockOrganization } from '~/lib/locks';
import { fail } from '~/http/errors';

type Rights = Pick<typeof roles.$inferSelect, 'permissions' | 'grantablePermissions'>;

const includes = (actions: string[], action: string) =>
  actions.includes('*') || actions.includes(action);

/** Read both roles for an employee acting on a member's request. A key can only narrow access. */
export const grantLimit = async (tx: Db) => {
  const me = caller('user');
  const ids = new Set([me.userId, me.onBehalfOf?.userId ?? me.userId]);

  const rows = await tx
    .select({ grants: roles.grantablePermissions })
    .from(users)
    .innerJoin(roles, and(eq(roles.orgId, users.orgId), eq(roles.key, users.role)))
    .where(and(inArray(users.id, [...ids]), eq(users.status, 'active')));

  return (action: string) =>
    rows.length === ids.size &&
    can(me, action) &&
    rows.every(({ grants }) => includes(grants, action));
};

export const assertGrantable = (allows: (action: string) => boolean, actions: string[]) => {
  const beyond = actions.filter((action) => !allows(action));

  if (beyond.length) {
    throw fail('BEYOND_OWN_PERMISSIONS', "You can't give these permissions to others", {
      permissions: beyond,
    });
  }
};

/** Removing an action also removes permission to give it. Reject explicit mismatches. */
export const grantsFor = (permissions: string[], requested?: string[], before?: Rights) => {
  const available = (action: string) => includes(permissions, action);

  if (requested === undefined) return before?.grantablePermissions.filter(available) ?? [];

  assertGrantable(available, requested);

  return [...new Set(requested)].toSorted();
};

/** Managing a member must not provide a way to take over a more powerful account. */
export const assertNotAbove = async (client: Db, targetRole: string) => {
  const me = caller('user');
  const [row] = await client.select().from(roles).where(eq(roles.key, targetRole)).limit(1);
  const allows = await grantLimit(client);

  if (
    !row ||
    row.permissions.some((action) => !can(me, action)) ||
    !row.grantablePermissions.every(allows)
  ) {
    throw fail('BEYOND_OWN_PERMISSIONS', "You can't manage someone with more access than you");
  }
};

/** Check every role in a batch before creating or moving any member. */
export const assertAssignable = async (client: Db, keys: string | string[]) => {
  await lockOrganization(client);
  const allows = await grantLimit(client);
  const wanted = [...new Set([keys].flat())];
  const rows = await client.select().from(roles).where(inArray(roles.key, wanted));

  if (rows.length !== wanted.length) throw fail('ROLE_NOT_FOUND', 'No such role');

  for (const row of rows) assertGrantable(allows, row.permissions);
};

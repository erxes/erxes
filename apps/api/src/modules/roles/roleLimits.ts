import { caller, type Db, roles } from '@erxes/core-db';
import { eq, inArray } from 'drizzle-orm';
import { can } from '~/http/access';
import { fail } from '~/http/errors';
import { lockTeam } from '~/modules/users/userRows';

/**
 * Nobody gives more than they have. An employee acting for a member holds only what both may do,
 * so the same check covers them.
 */
export const assertWithinOwn = (actions: string[]) => {
  const me = caller('user');
  const beyond = actions.filter((action) => !can(me, action));

  if (beyond.length) {
    throw fail('BEYOND_OWN_PERMISSIONS', "You can't give permissions you don't have", {
      permissions: beyond,
    });
  }
};

/** Managing a member must not provide a way to take over a more powerful account. */
export const assertNotAbove = async (client: Db, targetRole: string) => {
  const me = caller('user');
  const [row] = await client.select().from(roles).where(eq(roles.key, targetRole)).limit(1);

  if (!row || row.permissions.some((action) => !can(me, action))) {
    throw fail('BEYOND_OWN_PERMISSIONS', "You can't manage someone with more access than you");
  }
};

/**
 * Check every role in a batch before creating or moving any member. Under `lockTeam`, so someone
 * disabled or demoted a moment ago can no longer give a role.
 */
export const assertAssignable = (client: Db, keys: string | string[]) =>
  lockTeam(client, async () => {
    const wanted = [...new Set([keys].flat())];
    const rows = await client.select().from(roles).where(inArray(roles.key, wanted));

    if (rows.length !== wanted.length) throw fail('ROLE_NOT_FOUND', 'No such role');

    for (const row of rows) assertWithinOwn(row.permissions);
  });

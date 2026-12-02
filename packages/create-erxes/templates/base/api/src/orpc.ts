import type { PluginMember } from '@erxes/plugin-sdk';
import { checksPermission } from '@erxes/plugin-sdk/openapi';
import { ORPCError, os } from '@orpc/server';
import { withOrg } from '#/db/client.ts';

/** server.ts has verified the session token: `context.member` is the signed-in member. */
const base = os.$context<{ member: PluginMember }>();

/** The member holds `action`, and for a change the plugin is still in their plan. */
const mustAllow = (member: PluginMember, action: string, change: boolean) => {
  if (!member.can(action)) {
    throw new ORPCError('FORBIDDEN', { message: `You need the ${action} permission` });
  }

  if (change && !member.canChange()) {
    throw new ORPCError('FORBIDDEN', { message: 'Read-only: this plugin left your plan' });
  }
};

/** The API document names `action` on each route, so the assistant offers it only to who holds it. */
const inOrg = (action: string, change: boolean) =>
  checksPermission(
    base.middleware(({ context: { member }, next }) => {
      mustAllow(member, action, change);

      return withOrg(member.orgId, async (tx) => next({ context: { tx } }));
    }),
    [action],
    { reads: !change },
  );

/** A read: the member holds `action`; `context.tx` is their organisation's transaction. */
export const reads = (action: string) => base.use(inOrg(action, false));

/** A change: like `reads`, and refused while the organisation is read-only. */
export const writes = (action: string) => base.use(inOrg(action, true));

/**
 * A call to core for the member, who holds `action` (an agent's answer): no transaction, so a
 * slow answer holds no rows. Read what it needs in a `withOrg` of its own.
 */
export const callsCore = (action: string) =>
  base.use(
    checksPermission(
      base.middleware(({ context: { member }, next }) => {
        mustAllow(member, action, true);

        return next();
      }),
      [action],
      { reads: false },
    ),
  );

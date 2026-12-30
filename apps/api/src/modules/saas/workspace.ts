import type { SaasWorkspace } from '@erxes/core-contract';
import {
  entitlements,
  organizations,
  pluginInstallations,
  type Transaction,
  users,
  withOrg,
  withSystem,
} from '@erxes/core-db';
import { and, eq, ne, sql } from 'drizzle-orm';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { safeEqual } from '~/lib/crypto';
import { insertOrganization } from '~/modules/organizations/organizations.service';
import { forgetEntitlements, refreshEntitlements } from './entitlements';

/** `Authorization: Bearer <SAAS_PLATFORM_TOKEN>`: erxes.io calling core. */
export const platformAuthorized = (header: string | undefined) => {
  const token = config.saas.platformToken;
  const given = header?.startsWith('Bearer ') ? header.slice(7) : '';

  if (!token || !given) return false;

  return safeEqual(token, given);
};

/** Creates the organisation and its owner, or renames it; a taken subdomain is a 409. */
const upsertOrganization = async (tx: Transaction, orgId: string, input: SaasWorkspace) => {
  const [org] = await tx
    .select()
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .for('update')
    .limit(1);

  const { subdomain, name, country, currency, timezone } = input.organization;

  // Enabling it again would let people into a workspace waiting to be removed.
  if (org?.deletedAt)
    throw fail('WORKSPACE_DELETED', 'The workspace was deleted: restore it first');

  if (!org) {
    if (!input.owner) throw fail('OWNER_REQUIRED', 'A new workspace needs its owner');

    await insertOrganization(tx, {
      id: orgId,
      subdomain,
      name,
      country,
      currency,
      timezone,
      owner: input.owner,
    });
  } else if (org.subdomain !== subdomain || org.name !== name) {
    // Country and currency are the organisation's own settings after it is made.
    await tx
      .update(organizations)
      .set({ subdomain, name, updatedAt: sql`now()` })
      .where(eq(organizations.id, orgId));
  }

  return !org;
};

/**
 * Creates the workspace (organisation and owner) the first time; renames, enables or disables it,
 * or changes its Stripe customer, after. Then reads its plugins from Stripe.
 */
export const applyWorkspace = async (orgId: string, input: SaasWorkspace) => {
  const created = await withSystem('saas: workspace', async (tx) => {
    const isNew = await upsertOrganization(tx, orgId, input);
    const set = { orgStatus: input.status, stripeCustomerId: input.stripeCustomerId };

    if (input.status || input.stripeCustomerId) {
      await tx
        .insert(entitlements)
        .values({ orgId, ...set, fetchedAt: new Date(0) })
        .onConflictDoUpdate({ target: entitlements.orgId, set });
    }

    return isNew;
  });

  forgetEntitlements(orgId);

  const row = await refreshEntitlements(orgId);

  return {
    created,
    organizationStatus: row?.orgStatus ?? input.status ?? 'active',
    plugins: row?.plugins ?? [],
    bundles: row?.bundles ?? [],
  };
};

/** What erxes.io may read back: the workspace and its usage. */
export const workspaceUsage = (orgId: string) =>
  withOrg(orgId, async (tx) => {
    const [org] = await tx.select().from(organizations).limit(1);

    if (!org) throw fail('NOT_FOUND', 'No such workspace');

    const [row] = await tx.select().from(entitlements).limit(1);

    const [{ members } = { members: 0 }] = await tx
      .select({ members: sql<number>`count(*)::int` })
      .from(users)
      // Seats: who signs in. Members kept on the team without sign-in take none.
      .where(
        and(ne(users.status, 'disabled'), eq(users.isSupport, false), eq(users.canSignIn, true)),
      );

    const installed = await tx
      .select({
        plugin: pluginInstallations.plugin,
        status: pluginInstallations.status,
        statusReason: pluginInstallations.statusReason,
      })
      .from(pluginInstallations);

    return {
      id: org.id,
      subdomain: org.subdomain,
      name: org.name,
      organizationStatus: row?.orgStatus ?? 'active',
      deletedAt: org.deletedAt?.toISOString() ?? null,
      purgeAt: org.purgeAt?.toISOString() ?? null,
      checkedAt: row && row.fetchedAt.getTime() > 0 ? row.fetchedAt.toISOString() : null,
      usage: { teamMembers: members },
      plugins: installed,
    };
  });

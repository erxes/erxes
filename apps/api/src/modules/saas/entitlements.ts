import {
  type Db,
  entitlements,
  type EntitledPlugin,
  organizations,
  pluginInstallations,
  plugins,
  runAs,
  system,
  usedTokens,
  withOrg,
  withSystem,
} from '@erxes/core-db';
import { eq, inArray, lt, sql } from 'drizzle-orm';
import { notDeleted } from '~/modules/organizations/live';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { recordAudit } from '~/modules/audit/audit.service';
import { syncPluginDataFields } from '~/modules/dataExtensions/pluginFieldSync';
import { queueInstallJobs } from '~/modules/plugins/pluginJobs';
import { requestedScopes } from '~/modules/plugins/requestedScopes';
import { grantDefaultPermissions } from '~/modules/roles/defaultGrants';
import { accessOf, type EntitlementRow, NOT_IN_PLAN } from './access';
import { readStripe, type StripeEntitlements } from './stripe';

const log = logger.child({ component: 'saas' });

/** As erxes 3.x core caches a Stripe customer's plugins: older than this, read again (in the background). */
const FRESH_MS = 60_000;

type Change = 'installed' | 'resumed' | 'removed';

/** What a plugin's access asks of its installation, if anything. */
const changeOf = (
  access: ReturnType<typeof accessOf>,
  installation: typeof pluginInstallations.$inferSelect | undefined,
): Change | null => {
  const inPlan = access === 'full' || access === 'warning';

  if (inPlan && !installation) return 'installed';

  if (inPlan && installation?.status === 'disabled' && installation.statusReason === NOT_IN_PLAN)
    return 'resumed';

  if (access === 'off' && installation?.status === 'active') return 'removed';

  return null;
};

/** Turns installations on or off, in one update. */
const setStatus = async (
  tx: Db,
  list: { name: string }[],
  status: { status: 'active' | 'disabled'; statusReason: string | null },
) => {
  if (!list.length) return;

  await tx
    .update(pluginInstallations)
    .set({ ...status, updatedAt: sql`now()` })
    .where(
      inArray(
        pluginInstallations.plugin,
        list.map((plugin) => plugin.name),
      ),
    );
};

/**
 * Plugins follow their access: in the plan and not installed → installed
 * (with the scopes they ask for); `off` → turned off with `NOT_IN_PLAN`
 * (data kept, tokens refused); bought again → on again. Read-only plugins
 * stay installed (their tokens can still read). Ones the owner uninstalled
 * stay uninstalled.
 */
const reconcilePlugins = async (tx: Db, row: EntitlementRow, now = new Date()) => {
  const registered = await tx
    .select({ name: plugins.name, manifest: plugins.manifest })
    .from(plugins)
    .where(eq(plugins.status, 'active'));

  const installed = new Map(
    (await tx.select().from(pluginInstallations)).map((item) => [item.plugin, item]),
  );

  const changes = registered.flatMap((plugin) => {
    const change = changeOf(accessOf(row, plugin.name, now), installed.get(plugin.name));

    return change ? [{ plugin, change }] : [];
  });

  const named = (change: Change) =>
    changes.filter((item) => item.change === change).map((item) => item.plugin);

  const toInstall = named('installed');

  const made = toInstall.length
    ? await tx
        .insert(pluginInstallations)
        .values(
          toInstall.map((plugin) => ({
            plugin: plugin.name,
            grantedScopes: requestedScopes(plugin),
          })),
        )
        .onConflictDoNothing()
        .returning({
          orgId: pluginInstallations.orgId,
          plugin: pluginInstallations.plugin,
          updatedAt: pluginInstallations.updatedAt,
        })
    : [];

  // As an owner installing it: the plugin's `onInstall` jobs run (a copy of core's branches).
  const jobsOf = new Map(toInstall.map((plugin) => [plugin.name, plugin.manifest?.jobs]));

  await inOrder(made, (installation) =>
    queueInstallJobs(
      tx,
      installation.orgId,
      installation.plugin,
      jobsOf.get(installation.plugin),
      installation.updatedAt,
    ),
  );

  await inOrder(toInstall, async (plugin) => {
    await syncPluginDataFields(tx, plugin.name, plugin.manifest?.fields);
    await grantDefaultPermissions(tx, plugin.name, plugin.manifest?.permissionSets);
  });

  await setStatus(tx, named('resumed'), { status: 'active', statusReason: null });
  await setStatus(tx, named('removed'), { status: 'disabled', statusReason: NOT_IN_PLAN });

  return changes.map((item) => ({ plugin: item.plugin.name, change: item.change }));
};

/** Rows read on every request: kept a minute per process, replaced at once when this process refreshes. */
const cache = new Map<string, { row: EntitlementRow | null; at: number }>();
const inFlight = new Map<string, Promise<EntitlementRow | null>>();

/** Subdomains seen while refreshing, for the billing link (`SAAS_BILLING_URL` with `{subdomain}`). */
const subdomains = new Map<string, string>();

export const rememberSubdomain = (orgId: string, subdomain: string) =>
  subdomains.set(orgId, subdomain);

export const manageUrl = (orgId: string) => {
  if (!config.saas.billingUrl.includes('{subdomain}')) return config.saas.billingUrl;

  const subdomain = subdomains.get(orgId);

  return subdomain ? config.saas.billingUrl.replace('{subdomain}', subdomain) : null;
};

/** Drops this process's cached answer (the next request reads the database). */
export const forgetEntitlements = (orgId: string) => cache.delete(orgId);

const describe = (list: EntitledPlugin[] = []) =>
  list
    .map((plugin) => `${plugin.code}:${plugin.tier}:${plugin.status}`)
    .toSorted()
    .join(',');

/** Plugins that disappeared are marked lapsed (kept while still gone); ones that came back are cleared. */
const lapsedAfter = (before: EntitlementRow | undefined, answer: StripeEntitlements, now: Date) => {
  const codes = new Set(answer.plugins.map((plugin) => plugin.code));
  const lapsed: Record<string, string> = {};

  for (const [code, since] of Object.entries(before?.lapsed ?? {}))
    if (!codes.has(code)) lapsed[code] = since;

  for (const plugin of before?.plugins ?? [])
    if (!codes.has(plugin.code) && !lapsed[plugin.code]) lapsed[plugin.code] = now.toISOString();

  return lapsed;
};

/** Stores what Stripe said, makes installations follow, and audits what changed as the system. */
const storeAnswer = (orgId: string, name: string, answer: StripeEntitlements) =>
  withOrg(orgId, async (tx) => {
    const [before] = await tx.select().from(entitlements).for('update').limit(1);

    const now = new Date();

    const values = {
      plugins: answer.plugins,
      bundles: answer.bundles,
      lapsed: lapsedAfter(before, answer, now),
      fetchedAt: now,
      lastError: null,
    };

    const row = oneRow(
      await tx
        .insert(entitlements)
        .values({ orgId, ...values })
        .onConflictDoUpdate({ target: entitlements.orgId, set: values })
        .returning(),
    );

    const changes = await reconcilePlugins(tx, row, now);

    if (
      !before ||
      describe(before.plugins) !== describe(row.plugins) ||
      before.bundles.join(',') !== row.bundles.join(',') ||
      changes.length
    ) {
      await runAs(system('saas entitlements'), () =>
        recordAudit(tx, {
          action: 'saas.entitlements_changed',
          targetType: 'organization',
          targetId: orgId,
          targetLabel: name,
          metadata: {
            plugins: { before: before?.plugins ?? null, after: row.plugins },
            bundles: { before: before?.bundles ?? null, after: row.bundles },
            lapsed: row.lapsed,
            installations: changes,
          },
        }),
      );
    }

    return row;
  });

/** Stripe can't be read: the stored answer stays in force, with the error noted. */
const keepWithError = (orgId: string, error: unknown) => {
  log.warn(
    { org: orgId, err: error },
    'could not read entitlements from Stripe; keeping the last answer',
  );

  const message = error instanceof Error ? error.message : String(error);

  return withOrg(orgId, async (tx) => {
    const [row] = await tx
      .update(entitlements)
      .set({ lastError: message.slice(0, 300) })
      .returning();

    return row ?? null;
  });
};

const storedEntitlements = (orgId: string) =>
  withOrg(orgId, async (tx) => (await tx.select().from(entitlements).limit(1))[0] ?? null);

const fetchEntitlements = async (orgId: string) => {
  const [org] = await withSystem('saas: organisation', (tx) =>
    tx
      .select({ subdomain: organizations.subdomain, name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1),
  );

  if (!org) return null;

  rememberSubdomain(orgId, org.subdomain);

  // No Stripe customer: no plugins, as in erxes 3.x core.
  const customerId = (await storedEntitlements(orgId))?.stripeCustomerId;

  const answer = customerId
    ? await readStripe(customerId).then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      )
    : { value: { plugins: [], bundles: [] } };

  if ('error' in answer) return keepWithError(orgId, answer.error);

  return storeAnswer(orgId, org.name, answer.value);
};

/**
 * Reads what the organisation's Stripe customer has and stores it: plugins
 * that disappeared are marked lapsed (read-only, then off), ones that came
 * back are cleared, installations follow. If Stripe can't be read the stored
 * answer stays in force. Changes are audited as the system.
 */
export const refreshEntitlements = (orgId: string): Promise<EntitlementRow | null> => {
  const running = inFlight.get(orgId);

  if (running) return running;

  const run = fetchEntitlements(orgId)
    .then((row) => {
      cache.set(orgId, { row, at: Date.now() });

      return row;
    })
    .finally(() => inFlight.delete(orgId));

  inFlight.set(orgId, run);

  return run;
};

/**
 * The organisation's entitlements for a request: from this process's cache,
 * else the database; a stale answer is used while a fresh one is fetched in
 * the background; the very first time, Stripe is read (3 s at most, then
 * the organisation is let in and read again later).
 */
export const entitlementsOf = async (orgId: string): Promise<EntitlementRow | null> => {
  if (!config.saas.enabled) return null;

  const hit = cache.get(orgId);

  if (hit && Date.now() - hit.at < FRESH_MS) return hit.row;

  const row = await storedEntitlements(orgId);

  const failed = (error: unknown) => {
    log.warn({ org: orgId, err: error }, 'entitlement refresh failed');

    return null;
  };

  if (row) {
    cache.set(orgId, { row, at: Date.now() });

    if (Date.now() - row.fetchedAt.getTime() > FRESH_MS) refreshEntitlements(orgId).catch(failed);

    return row;
  }

  return Promise.race([
    refreshEntitlements(orgId).catch(failed),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 3_000)),
  ]);
};

/** Hourly: every organisation read again, and read-only plugins past their grace turned off. */
export const refreshAllEntitlements = async () => {
  if (!config.saas.enabled) return 0;

  const orgs = await withSystem('saas: organisations', (tx) =>
    tx.select({ id: organizations.id }).from(organizations).where(notDeleted),
  );

  let refreshed = 0;

  // One organisation at a time: Stripe is read once per organisation, not all at once.
  await inOrder(orgs, (org) =>
    refreshEntitlements(org.id)
      .then(() => (refreshed += 1))
      .catch((error: unknown) =>
        log.warn({ org: org.id, err: error }, 'entitlement refresh failed'),
      ),
  );

  await withSystem('saas: used tokens', (tx) =>
    tx.delete(usedTokens).where(lt(usedTokens.expiresAt, sql`now()`)),
  );

  return refreshed;
};

/** Before installing: only plugins in the plan (402 with where to buy it). */
export const assertPluginInPlan = async (orgId: string, name: string) => {
  const access = accessOf(await entitlementsOf(orgId), name);

  if (access === 'off' || access === 'read_only') {
    throw fail('NOT_IN_PLAN', `${name} is not in your plan`, {
      manageUrl: manageUrl(orgId),
    });
  }
};

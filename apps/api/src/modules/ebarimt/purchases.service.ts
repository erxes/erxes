import type { coreContract, EbarimtPurchaseQuery } from '@erxes/core-contract';
import {
  caller,
  type Db,
  ebarimtPurchaseLinks,
  ebarimtPurchases,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import type { InferContractRouterInputs } from '@orpc/contract';
import { and, desc, eq, gte, ilike, lt, or, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { containsPattern, keysetPage } from '~/lib/keyset';
import { EBARIMT_TIME_ZONE } from '@erxes/core-db/enums';
import { dayStartSql } from '~/lib/orgTime';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { readSecret, saveSecret } from '~/modules/secrets/vault';
import { signIn } from './itc';
import { configOf } from './plan';
import { LinkSecret, linkOf, purchaseFetchJob } from './purchaseFetch';
import { checkUrl } from './settings.service';

type Inputs = InferContractRouterInputs<typeof coreContract>['ebarimt'];

/** A fetch still `running` after this long was lost (its worker stopped): a new one may start. */
const FETCH_STALE_MINUTES = 45;

const needConfig = async (client: Db, id: string) => {
  const settings = await configOf(client, id);

  if (!settings) throw notFound('eBarimt config');

  return settings;
};

export const purchaseLink = async (client: Db, { ebarimtId }: { ebarimtId: string }) => {
  await needConfig(client, ebarimtId);

  return linkOf(client, ebarimtId);
};

const audit = (client: Db, action: string, settingsId: string, username: string) =>
  recordAudit(client, {
    action,
    targetType: 'ebarimt_settings',
    targetId: settingsId,
    targetLabel: username,
    metadata: { username },
  });

/**
 * Links the eBarimt user a config fetches purchases as, after the tax office lets it sign in; a
 * password or key left out is the one kept. Calls out: outside any scope. 400 INVALID_URL,
 * EBARIMT_SIGN_IN_FAILED; 404; 503 TAX_OFFICE_UNAVAILABLE.
 */
export const savePurchaseLink = async ({
  ebarimtId,
  password,
  apiKey,
  ...input
}: Inputs['savePurchaseLink']) => {
  checkUrl(input.authUrl);
  checkUrl(input.apiUrl);

  const kept = await withOrg(requestOrgId(), async (tx) => {
    await needConfig(tx, ebarimtId);

    const link = await linkOf(tx, ebarimtId);

    return link
      ? {
          secretId: link.secretId,
          ...LinkSecret.parse(JSON.parse(await readSecret(tx, link.secretId))),
        }
      : null;
  });

  const sealed = { password: password ?? kept?.password, apiKey: apiKey ?? kept?.apiKey };

  if (!sealed.password || !sealed.apiKey) {
    throw fail('EBARIMT_SIGN_IN_FAILED', 'Enter the eBarimt user’s password and the API key');
  }

  await signIn(input.authUrl, input.username, sealed.password);

  return withOrg(requestOrgId(), async (tx) => {
    const secretId = await saveSecret(tx, JSON.stringify(sealed), kept?.secretId);
    const values = { ...input, secretId, updatedBy: caller('user').userId };

    const row = oneRow(
      await tx
        .insert(ebarimtPurchaseLinks)
        .values({ settingsId: ebarimtId, ...values })
        .onConflictDoUpdate({
          target: [ebarimtPurchaseLinks.orgId, ebarimtPurchaseLinks.settingsId],
          set: { ...values, updatedAt: sql`now()` },
        })
        .returning(),
    );

    await audit(tx, 'ebarimt.purchases_linked', ebarimtId, row.username);

    return row;
  });
};

/** Forgets the eBarimt user (its secret goes with the row); the purchases stay. */
export const removePurchaseLink = async (client: Db, { ebarimtId }: { ebarimtId: string }) => {
  await needConfig(client, ebarimtId);

  const [removed] = await client
    .delete(ebarimtPurchaseLinks)
    .where(eq(ebarimtPurchaseLinks.settingsId, ebarimtId))
    .returning();

  if (removed) await audit(client, 'ebarimt.purchases_unlinked', ebarimtId, removed.username);

  return { ok: true as const };
};

const isRunning = (link: typeof ebarimtPurchaseLinks.$inferSelect) =>
  link.fetchStatus === 'running' &&
  link.fetchStartedAt !== null &&
  Date.now() - link.fetchStartedAt.getTime() < FETCH_STALE_MINUTES * 60_000;

/**
 * Starts fetching a range of days in the background; while one runs it answers that one.
 * 404, 409 EBARIMT_PURCHASES_NOT_LINKED.
 */
export const requestPurchaseFetch = async (
  client: Db,
  { ebarimtId, from, to }: Inputs['fetchPurchases'],
) => {
  await needConfig(client, ebarimtId);

  const link = await linkOf(client, ebarimtId);

  if (!link) {
    throw fail('EBARIMT_PURCHASES_NOT_LINKED', 'Link the company’s eBarimt user first');
  }

  if (isRunning(link)) return link;

  const row = oneRow(
    await client
      .update(ebarimtPurchaseLinks)
      .set({
        fetchStatus: 'running',
        fetchFrom: from,
        fetchTo: to,
        fetchCount: 0,
        fetchError: null,
        fetchStartedAt: sql`now()`,
        fetchedAt: null,
      })
      .where(eq(ebarimtPurchaseLinks.settingsId, ebarimtId))
      .returning(),
  );

  // The job reads the range from the link, so one still queued fetches this range too.
  await purchaseFetchJob.enqueue(client, {
    orgId: requestOrgId(),
    payload: { settingsId: ebarimtId },
    dedupeKey: ebarimtId,
  });

  return row;
};

/** The bill, the seller's registration number, or part of its name. */
const searchWhere = (search: string) =>
  or(
    eq(ebarimtPurchases.billId, search),
    eq(ebarimtPurchases.sellerRegNo, search),
    ilike(ebarimtPurchases.sellerName, containsPattern(search)),
  );

export const listPurchases = async (client: Db, query: EbarimtPurchaseQuery) => {
  await needConfig(client, query.ebarimtId);

  // Mongolia's days, as the fetch asks eBarimt for them, so a fetched range lists as fetched.
  const timeZone = EBARIMT_TIME_ZONE;

  return keysetPage(
    client,
    {
      table: ebarimtPurchases,
      id: ebarimtPurchases.id,
      createdAt: ebarimtPurchases.billDate,
      countCap: 10_000,
    },
    and(
      eq(ebarimtPurchases.settingsId, query.ebarimtId),
      query.from ? gte(ebarimtPurchases.billDate, dayStartSql(query.from, timeZone)) : undefined,
      query.to ? lt(ebarimtPurchases.billDate, dayStartSql(query.to, timeZone, 1)) : undefined,
      query.search ? searchWhere(query.search) : undefined,
    ),
    query,
    (where, orderBy, limit) =>
      client
        .select()
        .from(ebarimtPurchases)
        .where(where)
        .orderBy(...orderBy, desc(ebarimtPurchases.id))
        .limit(limit),
  );
};

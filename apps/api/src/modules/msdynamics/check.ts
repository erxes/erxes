import { MSD_SYNC_ACTIONS_OF, type MsdSyncAction, type MsdSyncKind } from '@erxes/core-contract';
import { actorOf, caller, type Db, msdSyncLogs, newId, withOrg } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { inOrder } from '~/lib/sequence';
import { logger } from '~/logger';
import { clientOf } from '~/modules/integrations/connections';
import { msdynamics } from '~/modules/integrations/msdynamics';
import { readSource, type Source } from './catalog';
import type { Planned } from './plan';
import { planCategories } from './planCategories';
import { planCustomers } from './planCustomers';
import { planPrices } from './planPrices';
import { planProducts } from './planProducts';
import { msdConnection } from './sync';

const log = logger.child({ component: 'msdynamics' });

const planOf = (tx: Db, source: Source) => {
  switch (source.kind) {
    case 'products':
      return planProducts(tx, source);
    case 'categories':
      return planCategories(tx, source.categories);
    case 'prices':
      return planPrices(tx, source.prices, source.priority);
    case 'customers':
      return planCustomers(tx, source.customers);
  }
};

/** The connection's client, read in a short scope; 409 NOT_CONNECTED without one. */
const openClient = async (orgId: string) => {
  const client = await withOrg(orgId, async (tx) => {
    const connection = await msdConnection(tx);

    return connection ? clientOf(tx, msdynamics, connection) : null;
  });

  if (!client) {
    throw fail('NOT_CONNECTED', 'Connect Microsoft Dynamics in Settings › Integrations');
  }

  return client;
};

/** Reads Business Central and compares; calls out between short scopes. */
const planNow = async (orgId: string, kind: MsdSyncKind) => {
  const source = await readSource(await openClient(orgId), kind);

  return withOrg(orgId, (tx) => planOf(tx, source));
};

const rowsOf = (rows: Planned[]) => rows.map((planned) => planned.row);

/** What syncing `kind` would create, update and delete. Call outside any scope. */
export const checkKind = async (orgId: string, kind: MsdSyncKind) => {
  const plan = await planNow(orgId, kind);

  return {
    create: rowsOf(plan.create),
    update: rowsOf(plan.update),
    delete: rowsOf(plan.delete),
    matched: plan.matched,
  };
};

const messageOf = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/**
 * Checks again and does `action` for the rows of `codes` still found, each in
 * its own scope so one that fails leaves the rest; keeps the sync in the
 * history. Call outside any scope.
 */
export const syncKind = async (
  orgId: string,
  kind: MsdSyncKind,
  action: MsdSyncAction,
  codes: string[],
) => {
  if (!MSD_SYNC_ACTIONS_OF[kind].includes(action)) {
    throw fail('INVALID_INPUT', `${kind} can't ${action}`, {
      issues: [{ path: ['action'], message: `${kind} can't ${action}` }],
    });
  }

  // The member who asked: the scopes below run as the background.
  const createdBy = actorOf(caller()).actorId;
  const plan = await planNow(orgId, kind);
  const wanted = new Set(codes);
  const picked = plan[action].filter((planned) => wanted.has(planned.row.code));
  const found = new Set(picked.map((planned) => planned.row.code));

  const failed = codes
    .filter((code) => !found.has(code))
    .map((code) => ({ code, error: 'No longer found by the check; check again' }));

  let done = 0;

  await inOrder(picked, async (planned) => {
    try {
      await withOrg(orgId, (tx) => planned.apply(tx));
      done += 1;
    } catch (error) {
      failed.push({ code: planned.row.code, error: messageOf(error) });
    }
  });

  await withOrg(orgId, (tx) =>
    tx.insert(msdSyncLogs).values({
      id: newId(),
      kind,
      action,
      done,
      failed: failed.slice(0, 500),
      createdBy,
    }),
  );

  log.info({ orgId, kind, action, done, failed: failed.length }, 'Microsoft Dynamics sync');

  return { done, failed };
};

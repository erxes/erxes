import {
  type CorePermission,
  type coreContract,
  LoyaltyBalance,
  type LoyaltyChanged,
  LoyaltyEntry,
  type LoyaltyOwnerType,
  monthsLater,
  type PluginScope,
} from '@erxes/core-contract';
import type { InferContractRouterInputs } from '@orpc/contract';
import { createRouterClient, onError } from '@orpc/server';
import type { CoreClient } from '../client';
import { runDaily, mergeOwners } from './jobs';
import { balanceOut, type DoubleCaller, newLedger, ownerKey } from './ledger';
import { asInvalidInput, loyaltyRouter } from './router';

/** The loyalty part of core's typed client: what `core.forOrg(orgId)` gives a plugin. */
export type LoyaltyClients = Pick<CoreClient, 'loyalty' | 'loyaltyPrograms'>;

export type LoyaltyScope = Extract<PluginScope, `loyalty:${string}`>;

export type LoyaltyPermission = Extract<CorePermission, `loyalty.${string}`>;

/**
 * Whom the clients act as: a plugin (both loyalty scopes unless `scopes` says otherwise), or a
 * member (every loyalty permission unless `permissions` says otherwise).
 */
export type LoyaltyCaller =
  | { plugin: string; scopes?: LoyaltyScope[] }
  | { member: string; permissions?: LoyaltyPermission[] };

/** What `loyaltyPrograms.create` takes. */
export type LoyaltyProgramSeed = InferContractRouterInputs<
  (typeof coreContract)['loyaltyPrograms']
>['create'];

const SCOPES: LoyaltyScope[] = ['loyalty:read', 'loyalty:write'];

const PERMISSIONS: LoyaltyPermission[] = ['loyalty.view', 'loyalty.adjust', 'loyalty.manage'];

const ofOrg = <Row extends { orgId: string }>(rows: Iterable<Row>, orgId: string) =>
  [...rows].filter((row) => row.orgId === orgId);

const callerOf = (as: LoyaltyCaller): DoubleCaller =>
  'plugin' in as
    ? { type: 'plugin', plugin: as.plugin, scopes: as.scopes ?? SCOPES }
    : { type: 'member', userId: as.member, permissions: as.permissions ?? PERMISSIONS };

/**
 * Core's loyalty points in memory, for a plugin's tests: `loyaltyPrograms` and `loyalty` on
 * oRPC's `implement()` over the real contract, so calls validate, answer and fail as core's
 * do, with core's error codes and data. It follows core's rules: dedupe keys, insufficient
 * points, what is left to reverse, expiry without lots, tiers, archived programmes and which
 * plugin may use which programme. Every owner exists until `unknownOwner` says otherwise.
 *
 *   const double = loyaltyDouble();
 *   const program = await double.addProgram(orgId, { name: 'Club', pointValue: 100, plugins: ['sales'] });
 *   vi.mock('#/core.ts', () => ({
 *     core: { forOrg: (orgId: string) => ({ ...otherFakes, ...double.forOrg(orgId, { plugin: 'sales' }) }) },
 *   }));
 */
export const loyaltyDouble = (options: { now?: Date } = {}) => {
  const ledger = newLedger(new Date(options.now ?? Date.now()));
  const router = loyaltyRouter(ledger);
  const clients = new Map<string, LoyaltyClients>();

  const forOrg = (orgId: string, as: LoyaltyCaller): LoyaltyClients => {
    const caller = callerOf(as);
    const key = JSON.stringify([orgId, caller]);
    const known = clients.get(key);

    if (known) return known;

    const routerClient: LoyaltyClients = createRouterClient(router, {
      context: { orgId, caller },
      interceptors: [onError(asInvalidInput)],
    });

    // The router client is a proxy with no keys of its own: a plain object, so it spreads.
    const client: LoyaltyClients = {
      loyalty: routerClient.loyalty,
      loyaltyPrograms: routerClient.loyaltyPrograms,
    };

    clients.set(key, client);

    return client;
  };

  return {
    /** The loyalty clients `core.forOrg(orgId)` gives, acting as a plugin or a member. */
    forOrg,
    /** Adds a programme as a member with loyalty.manage would. */
    addProgram: (orgId: string, fields: LoyaltyProgramSeed) =>
      forOrg(orgId, { member: 'loyalty-double' }).loyaltyPrograms.create(fields),
    /** The time every write, expiry and tier window reads. */
    now: () => new Date(ledger.clock.now),
    setNow: (date: Date | string) => {
      ledger.clock.now = new Date(date);
    },
    /** Moves the clock forward: calendar months in UTC, then days, hours and minutes. */
    advance: (by: { months?: number; days?: number; hours?: number; minutes?: number }) => {
      const moved = monthsLater(ledger.clock.now, by.months ?? 0);
      const extra = ((by.days ?? 0) * 24 + (by.hours ?? 0)) * 60 + (by.minutes ?? 0);

      ledger.clock.now = new Date(moved.getTime() + extra * 60_000);
    },
    /** Core's daily job, for every organisation: expiry, then tiers a window decides. */
    runDaily: () => runDaily(ledger),
    /** Core merging contacts: `mergedId` into `keepId`, which keeps its points and history. */
    merge: (
      orgId: string,
      merge: { ownerType: LoyaltyOwnerType; keepId: string; mergedId: string },
    ) => mergeOwners(ledger, orgId, merge),
    /** Makes an owner one the organisation doesn't have: writes for it are 404. */
    unknownOwner: (orgId: string, owner: { ownerType: LoyaltyOwnerType; ownerId: string }) => {
      ledger.gone.add(ownerKey(orgId, owner.ownerType, owner.ownerId));
    },
    /** The organisation's entries, oldest first, as `loyalty.entries` sends them. */
    entries: (orgId: string): LoyaltyEntry[] =>
      ofOrg(ledger.entries, orgId).map((row) => LoyaltyEntry.parse(row)),
    /** The balances written for the organisation, as `loyalty.balance` sends them. */
    balances: (orgId: string): LoyaltyBalance[] =>
      ofOrg(ledger.balances.values(), orgId).map((row) =>
        LoyaltyBalance.parse(balanceOut(ledger, row)),
      ),
    /** The `core.loyalty.changed` payloads published for the organisation, oldest first. */
    changed: (orgId: string): LoyaltyChanged[] =>
      ofOrg(ledger.changed, orgId).map(({ payload }) => payload),
  };
};

export type LoyaltyDouble = ReturnType<typeof loyaltyDouble>;

import type { IntegrationScope } from '@erxes/core-contract';
import { caller, integrationConnections } from '@erxes/core-db';
import type { Listing } from '@erxes/plugin-sdk/integrations';
import { and, eq, isNull, or, type SQL, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { manages, uses } from './connectable';
import { ensureOffered, keyedOf } from './registry';

export type OrgScope = Extract<IntegrationScope, 'org'>;

const ORG_ONLY: readonly IntegrationScope[] = ['org'];

export const scopesOf = (integration: Listing) => integration.scopes ?? ORG_ONLY;

export const allowsPersonal = (integration: Listing) => scopesOf(integration).includes('personal');

const ownerColumn = integrationConnections.ownerId;

const own = (userId: string) => eq(ownerColumn, userId);

const personOf = () => {
  const who = caller();

  return who.type === 'user' && !who.key ? who.userId : null;
};

/**
 * The connections the caller reaches: core's own work all of them, a member the organisation's
 * and their own, a key, a plugin or a customer only the organisation's.
 */
const reachable = (): SQL | undefined => (caller().type === 'system' ? undefined : pickable());

/** Orders the member's own connections before the organisation's. */
export const ownFirst = sql`${ownerColumn} is null`;

/** `where` on the connections the caller reaches. */
export const withinReach = (where?: SQL) => and(reachable(), where);

/**
 * The connections a pick by integration may land on: a member's own and the organisation's;
 * for anyone else, a key and core's own work included, only the organisation's. `org` is for what
 * the whole organisation runs, an AI employee: only the organisation's, whoever asks.
 */
export const pickable = (scope?: OrgScope): SQL | undefined => {
  const person = scope === 'org' ? null : personOf();

  return person ? or(isNull(ownerColumn), own(person)) : isNull(ownerColumn);
};

/**
 * The integration's connections the caller may use: a member their own, and the organisation's
 * while their role manages it; a key the organisation's it opens or manages; anyone else only
 * the organisation's.
 */
export const usable = (integration: Listing): SQL | undefined => {
  const who = caller();

  if (who.type !== 'user') return isNull(ownerColumn);

  if (who.key) return uses(integration) ? isNull(ownerColumn) : sql`false`;

  return manages(integration) ? pickable() : own(who.userId);
};

export const callerMayUse = (ownerId: string | null) => {
  const who = caller();

  return who.type !== 'user' || !who.key || ownerId === null;
};

/** The owner a new connection gets: the member for a personal one, none for the organisation's. */
export const ownerFor = (integration: Listing, scope: IntegrationScope) => {
  if (!scopesOf(integration).includes(scope)) {
    throw fail(
      'NOT_ALLOWED',
      scope === 'personal'
        ? `${integration.name} connects for the whole organisation only`
        : `${integration.name} connects for one member only`,
    );
  }

  if (scope === 'personal') {
    const person = personOf();

    if (!person) throw fail('NOT_ALLOWED', 'A key connects for the organisation only');

    return person;
  }

  if (!manages(integration)) {
    throw fail('NOT_ALLOWED', "Your role doesn't allow this", {
      permission: integration.permission,
    });
  }

  return null;
};

/** The caller sees it in Settings: their role manages it, or a member may connect their own. */
export const listed = (integration: Listing) => manages(integration) || allowsPersonal(integration);

/** The integration, when the caller sees it in Settings or their key opens it. */
export const listable = (key: string) => {
  const integration = keyedOf(key);

  ensureOffered(integration);

  if (!listed(integration) && !uses(integration)) {
    throw fail('NOT_ALLOWED', "Your role doesn't allow this", {
      permission: integration.permission,
    });
  }

  return integration;
};

/** Refuses a change to a connection that is neither the member's own nor one their role manages. */
export const ensureEditable = (integration: Listing, row: { ownerId: string | null }) => {
  if (row.ownerId === null ? manages(integration) : row.ownerId === personOf()) return;

  throw fail('NOT_ALLOWED', "Your role doesn't allow this", { permission: integration.permission });
};

import { seedLeadStages } from '~/modules/leads/leadStages.service';
import { seedUnitTypes } from '~/modules/units/unitTypes.service';
import type { Db, MemberRestrictions } from '@erxes/core-db';
import { assertTeam } from '~/modules/units/unitRows';
import { newId, organizations, users, withSystem } from '@erxes/core-db';
import { currencyOfCountry, timezoneOfCountry } from '@erxes/core-contract';
import { sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { diffRows } from '~/lib/changes';
import { oneRow } from '~/lib/rows';
import { rescheduleAutomations } from '~/modules/automations/triggers';
import { rescheduleBroadcasts } from '~/modules/broadcasts/schedules.service';
import { carryRampDay } from '~/modules/email/ramp';
import { installPluginsForNewOrganization } from '~/modules/plugins/plugins.service';
import { seedRoles } from '~/modules/roles/roles.service';

const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

interface Region {
  country?: string;
  currency?: string;
  timezone?: string;
}

/** The currency to keep: the one asked for, else the new country's, else the current one. */
const currencyFor = (input: Region, current: { country: string | null; currency: string }) =>
  input.currency ??
  (input.country && input.country !== current.country ? currencyOfCountry(input.country) : null) ??
  current.currency;

/** The scope's organisation (`withOrg`). */
export const getOrganization = async (client: Db) => {
  const [row] = await client.select().from(organizations).limit(1);

  if (!row) {
    throw notFound('Organization');
  }

  return row;
};

interface NewOrganization extends Region {
  /** Given by the SaaS control plane; new otherwise. */
  id?: string;
  subdomain: string;
  name: string;
  /** Origin-detected fallback (e.g. `cf-timezone` header) used when `timezone` is omitted. */
  defaultTimezone?: string;
  owner: { email: string; fullName?: string; passwordHash?: string };
}

/** Postgres reads the zone too (the email ramp's day): one its time zone data lacks is refused. */
const isKnownZone = async (tx: Db, timezone: string) => {
  const { rows } = await tx.execute<{ known: boolean }>(
    sql`select exists (select 1 from pg_timezone_names where name = ${timezone}) as known`,
  );

  return Boolean(rows[0]?.known);
};

const assertKnownZone = async (tx: Db, timezone: string) => {
  if (await isKnownZone(tx, timezone)) return;

  const message = 'a time zone like Asia/Ulaanbaatar or UTC';

  throw fail('INVALID_INPUT', message, { issues: [{ path: ['timezone'], message }] });
};

/** Picks the initial zone: explicit input, then origin header, then country's default, else UTC. */
const initialTimezone = async (
  tx: Db,
  input: Pick<NewOrganization, 'timezone' | 'defaultTimezone' | 'country'>,
) => {
  if (input.timezone) {
    await assertKnownZone(tx, input.timezone);

    return input.timezone;
  }

  if (input.defaultTimezone && (await isKnownZone(tx, input.defaultTimezone))) {
    return input.defaultTimezone;
  }

  const fromCountry = timezoneOfCountry(input.country);

  if (fromCountry && (await isKnownZone(tx, fromCountry))) return fromCountry;

  return 'UTC';
};

/** Creates an organisation with its first owner (active) inside `tx`. */
export const insertOrganization = async (tx: Db, input: NewOrganization) => {
  const subdomain = input.subdomain.trim().toLowerCase();

  if (!SUBDOMAIN.test(subdomain)) {
    throw fail('INVALID_SUBDOMAIN', 'Use letters, digits and dashes (1–63)');
  }

  const timezone = await initialTimezone(tx, input);

  const organization = oneRow(
    await tx
      .insert(organizations)
      .values({
        id: input.id ?? newId(),
        subdomain,
        name: input.name.trim(),
        country: input.country ?? null,
        currency: currencyFor(input, { country: null, currency: 'USD' }),
        timezone,
      })
      .returning(),
  );

  await seedRoles(tx, organization.id);
  await seedLeadStages(tx, organization.id);
  await seedUnitTypes(tx, organization.id);

  const owner = oneRow(
    await tx
      .insert(users)
      .values({
        id: newId(),
        orgId: organization.id,
        email: input.owner.email.trim().toLowerCase(),
        fullName: input.owner.fullName?.trim() || null,
        passwordHash: input.owner.passwordHash ?? null,
        role: 'owner',
        status: 'active',
      })
      .returning(),
  );

  await installPluginsForNewOrganization(tx, organization.id);

  return { organization, owner };
};

/** Creates an organisation with its first owner (bootstrap script, setup, tests). */
export const createOrganization = (input: NewOrganization) =>
  withSystem('create organization', (tx) => insertOrganization(tx, input));

/** Sets the organisation's time zone from the owner's origin when it is still on the UTC default. */
export const adoptDefaultTimezone = async (tx: Db, timezone: string | undefined) => {
  if (!timezone || timezone === 'UTC') return;

  const [before] = await tx.select().from(organizations).limit(1).for('update');

  if (!before) throw notFound('Organization');

  if (before.timezone !== 'UTC' || !(await isKnownZone(tx, timezone))) return;

  await updateOrganization(tx, { timezone });
};

/**
 * Renames the organisation or changes where it works. A new country without
 * a currency also takes that country's currency; products and invoices keep
 * the currency they were made in. A new time zone moves its scheduled and
 * date automations to the new clock.
 */
export const updateOrganization = async (
  tx: Db,
  input: Region & {
    name?: string;
    timezone?: string;
    currencies?: string[];
    /** null clears it. */
    phone?: string | null;
    email?: string | null;
    memberRestrictions?: MemberRestrictions;
  },
) => {
  const before = await getOrganization(tx);

  if (input.memberRestrictions) {
    const { allBranchesUserIds, allDepartmentsUserIds } = input.memberRestrictions;

    await assertTeam(tx, 'memberRestrictions', [...allBranchesUserIds, ...allDepartmentsUserIds]);
  }

  const countryZone =
    !input.timezone &&
    input.country &&
    input.country !== before.country &&
    before.timezone === 'UTC'
      ? timezoneOfCountry(input.country)
      : null;

  const timezone =
    input.timezone ??
    (countryZone && (await isKnownZone(tx, countryZone)) ? countryZone : before.timezone);

  if (input.timezone && input.timezone !== before.timezone)
    await assertKnownZone(tx, input.timezone);

  const row = oneRow(
    await tx
      .update(organizations)
      .set({
        name: input.name ?? before.name,
        country: input.country ?? before.country,
        currency: currencyFor(input, before),
        currencies: input.currencies ?? before.currencies,
        timezone,
        phone: input.phone === undefined ? before.phone : input.phone,
        email: input.email === undefined ? before.email : input.email,
        memberRestrictions: input.memberRestrictions ?? before.memberRestrictions,
        updatedAt: sql`now()`,
      })
      .returning(),
  );

  if (timezone !== before.timezone) {
    await rescheduleAutomations(tx, timezone);
    await rescheduleBroadcasts(tx, timezone);
    await carryRampDay(tx, before.timezone, timezone);
  }

  return { organization: row, changes: diffRows(before, row, ['settings']) };
};

import type { LoyaltyChanged, LoyaltyOwnerType } from '@erxes/core-contract';
import { z } from 'zod';
import type { LoyaltyClients, LoyaltyProgramSeed } from './loyaltyDouble';

// What the loyalty scenarios run against, and the few checks they make. No test framework: a
// failed check throws an Error that says where the answer differs.

/**
 * What the scenarios call: the SDK's double, or core's API (core's own tests). Give each scenario
 * a driver of its own, on an organisation of its own.
 */
export interface LoyaltyDriver {
  /** Two plugins the driver acts as, each installed with loyalty:read and loyalty:write. */
  readonly plugins: readonly [string, string];
  /** A plugin's loyalty clients, as `core.forOrg(orgId)` gives them. */
  plugin: (name: string) => LoyaltyClients;
  /** A member's loyalty clients, with loyalty.view, loyalty.adjust and loyalty.manage. */
  member: () => LoyaltyClients;
  /** A new customer or company of the organisation; its id. */
  owner: (type: LoyaltyOwnerType) => Promise<string>;
  /** An id no customer or company of the organisation has. */
  unknownOwner: (type: LoyaltyOwnerType) => Promise<string>;
  /** The time loyalty takes every write, expiry and tier window from. */
  now: () => Promise<Date>;
  /** Moves that clock forward: calendar months in UTC, then days. */
  advance: (by: { months?: number; days?: number }) => Promise<void>;
  /** Core's daily job, now. */
  daily: () => Promise<void>;
  /** Core merging contacts: `mergedId` into `keepId`. */
  merge: (type: LoyaltyOwnerType, keepId: string, mergedId: string) => Promise<void>;
  /** The `core.loyalty.changed` payloads published in the organisation so far, oldest first. */
  changed: () => Promise<LoyaltyChanged[]>;
}

/** Calls and what they answer: a rule of loyalty, as a plugin sees it. */
export interface LoyaltyScenario {
  name: string;
  run: (driver: LoyaltyDriver) => Promise<void>;
}

const show = (value: unknown) => JSON.stringify(value) ?? String(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Where `actual` differs: objects in part (the keys `expected` names), arrays and values whole. */
const mismatch = (actual: unknown, expected: unknown, path: string): string | null => {
  const differs = `${path}: expected ${show(expected)}, got ${show(actual)}`;

  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return differs;

    for (const [index, item] of expected.entries()) {
      const found = mismatch(actual[index], item, `${path}[${index}]`);

      if (found) return found;
    }

    return null;
  }

  if (isRecord(expected)) {
    if (!isRecord(actual)) return differs;

    for (const [key, value] of Object.entries(expected)) {
      const found = mismatch(actual[key], value, `${path}.${key}`);

      if (found) return found;
    }

    return null;
  }

  return Object.is(actual, expected) ? null : differs;
};

/** Throws unless `actual` has what `expected` names (objects in part, arrays whole). */
export const expectMatch = (actual: unknown, expected: unknown, what = 'answer') => {
  const found = mismatch(actual, expected, what);

  if (found) throw new Error(found);
};

/** What an `ORPCError` carries, from core's API or the double alike. */
const ErrorFields = z.object({ code: z.string(), status: z.number(), data: z.unknown() });

type ErrorFields = z.infer<typeof ErrorFields>;

/** Throws unless `call` fails with this code (and the status and data given). */
export const expectError = async (
  call: Promise<unknown>,
  expected: Pick<ErrorFields, 'code'> & Partial<ErrorFields>,
  what = 'call',
) => {
  const outcome = await call.then(
    (result) => ({ failed: false, result }),
    (error: unknown) => ({ failed: true, result: error }),
  );

  if (!outcome.failed) {
    throw new Error(`${what}: expected ${expected.code}, got ${show(outcome.result)}`);
  }

  const fields = ErrorFields.safeParse(outcome.result);

  if (!fields.success) {
    throw new Error(`${what}: expected ${expected.code}, got ${String(outcome.result)}`);
  }

  expectMatch(fields.data, expected, what);
};

/** Runs `run` on each item, each after the one before: steps that must keep their order. */
export const inOrder = <T>(items: Iterable<T>, run: (item: T, index: number) => Promise<unknown>) =>
  Array.from(items).reduce<Promise<void>>(async (previous, item, index) => {
    await previous;
    await run(item, index);
  }, Promise.resolve());

/**
 * A programme that names the driver's first plugin, a customer, and the clients a scenario
 * calls with: `owner` is the programme and the customer, to spread into a call.
 */
export const club = async (driver: LoyaltyDriver, fields: Partial<LoyaltyProgramSeed> = {}) => {
  const [first, second] = driver.plugins;
  const member = driver.member();

  const program = await member.loyaltyPrograms.create({
    name: 'Club',
    pointValue: 100,
    plugins: [first],
    ...fields,
  });

  const customer = await driver.owner('customer');

  return {
    program,
    customer,
    owner: { programId: program.id, ownerType: 'customer' as const, ownerId: customer },
    member,
    sales: driver.plugin(first),
    other: driver.plugin(second),
  };
};

/** The owner's balance row in one programme. */
export const balanceIn = async (
  client: LoyaltyClients,
  owner: { programId: string; ownerType: LoyaltyOwnerType; ownerId: string },
) => {
  const { data } = await client.loyalty.balance(owner);
  const [row] = data;

  if (!row) throw new Error(`no balance row for ${show(owner)}`);

  return row;
};

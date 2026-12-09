import type { LoyaltyEntriesQuery } from '@erxes/core-contract';
import {
  caller,
  type Db,
  loyaltyEntries,
  loyaltyPrograms,
  requestOrgId,
  withOrg,
} from '@erxes/core-db';
import { and, eq, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import { keysetPage } from '~/lib/keyset';
import type { Owner } from './balances';
import { balancesOf } from './expiry';
import { listPrograms } from './programs.service';
import { usableProgram, usedBy } from './programRows';

// The reads. An owner the organisation doesn't have reads as zeros, never 404.

/** One row per live programme the caller may use, or `programId`'s (archived too). */
export const balances = async (tx: Db, input: Owner & { programId?: string }) => {
  const owner = { ownerType: input.ownerType, ownerId: input.ownerId };

  const programs = input.programId
    ? [await usableProgram(tx, input.programId)]
    : (await listPrograms(tx, {})).data;

  return { data: await balancesOf(tx, owner, programs) };
};

/** Entries newest first, an owner's or a record's, in the programmes the caller may use. */
export const listEntries = async (tx: Db, query: z.output<typeof LoyaltyEntriesQuery>) => {
  if (query.programId) await usableProgram(tx, query.programId);

  const visible = usedBy(caller());

  const filters = and(
    visible
      ? inArray(
          loyaltyEntries.programId,
          tx.select({ id: loyaltyPrograms.id }).from(loyaltyPrograms).where(visible),
        )
      : undefined,
    query.programId ? eq(loyaltyEntries.programId, query.programId) : undefined,
    query.ownerType ? eq(loyaltyEntries.ownerType, query.ownerType) : undefined,
    query.ownerId ? eq(loyaltyEntries.ownerId, query.ownerId) : undefined,
    query.targetType ? eq(loyaltyEntries.targetType, query.targetType) : undefined,
    query.targetId ? eq(loyaltyEntries.targetId, query.targetId) : undefined,
    query.kind ? eq(loyaltyEntries.kind, query.kind) : undefined,
  );

  return keysetPage(
    tx,
    {
      table: loyaltyEntries,
      id: loyaltyEntries.id,
      createdAt: loyaltyEntries.createdAt,
      countCap: 10_000,
    },
    filters,
    query,
    (where, orderBy, limit) =>
      tx
        .select()
        .from(loyaltyEntries)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit),
  );
};

/**
 * The signed-in customer's points in each live programme, zeros where they have none, with the
 * programme's name, what a point is worth and the tier's name.
 */
const customerPoints = async (tx: Db, customerId: string) => {
  const { data: programs } = await listPrograms(tx, {});
  const byId = new Map(programs.map((program) => [program.id, program]));

  const rows = await balancesOf(tx, { ownerType: 'customer', ownerId: customerId }, programs);

  return {
    data: rows.flatMap((row) => {
      const program = byId.get(row.programId);

      if (!program) return [];

      const tier = program.tiers.find((known) => known.key === row.tier);

      return [
        {
          ...row,
          programName: program.name,
          pointValue: program.pointValue,
          tierName: tier?.name ?? null,
        },
      ];
    }),
  };
};

/** The signed-in customer's points (`customerAccount.points`), in a short scope of its own. */
export const myPoints = () =>
  withOrg(requestOrgId(), (tx) => customerPoints(tx, caller('customer').customerId));

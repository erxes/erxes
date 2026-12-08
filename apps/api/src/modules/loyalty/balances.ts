import type { LoyaltyOwnerType } from '@erxes/core-contract';
import { companies, customers, type Db, loyaltyBalances } from '@erxes/core-db';
import { and, eq, sql } from 'drizzle-orm';
import { notFound } from '~/http/errors';
import { oneRow } from '~/lib/rows';
import { type ProgramRow, startingTier } from './programRows';

// An owner's balance in a programme: one row, changed only under its lock.

export type BalanceRow = typeof loyaltyBalances.$inferSelect;

/** Who holds points: a customer or a company of the organisation. */
export type Owner = {
  ownerType: LoyaltyOwnerType;
  ownerId: string;
};

/** An owner in a programme, as maps of balance rows key them. */
export const rowKey = (row: Owner & { programId: string }) =>
  `${row.programId}|${row.ownerType}|${row.ownerId}`;

/** The owner's row in the programme. */
export const balanceOf = (programId: string, owner: Owner) =>
  and(
    eq(loyaltyBalances.programId, programId),
    eq(loyaltyBalances.ownerType, owner.ownerType),
    eq(loyaltyBalances.ownerId, owner.ownerId),
  );

/**
 * 404 unless the organisation has the customer or company. Its row is key-share locked to the
 * end of the write, so a merge or delete of it waits for the write, and a write after one finds
 * it gone.
 */
export const checkOwner = async (tx: Db, owner: Owner) => {
  const found =
    owner.ownerType === 'customer'
      ? await tx
          .select({ id: customers.id })
          .from(customers)
          .where(eq(customers.id, owner.ownerId))
          .for('key share')
      : await tx
          .select({ id: companies.id })
          .from(companies)
          .where(eq(companies.id, owner.ownerId))
          .for('key share');

  if (!found.length) throw notFound(owner.ownerType === 'customer' ? 'Customer' : 'Company');
};

/**
 * The owner's balance row in the programme, made at zero when there was none, and locked to the
 * end of the transaction: every write takes it first, so writes to one balance take turns.
 */
export const lockBalance = async (tx: Db, program: ProgramRow, owner: Owner) => {
  await tx
    .insert(loyaltyBalances)
    .values({ programId: program.id, ...owner, tier: startingTier(program) })
    .onConflictDoNothing();

  return oneRow(
    await tx.select().from(loyaltyBalances).where(balanceOf(program.id, owner)).for('update'),
  );
};

/** Sets these locked balances' points and tiers, in one statement. */
export const saveBalances = async (
  tx: Db,
  rows: Pick<BalanceRow, 'programId' | 'ownerType' | 'ownerId' | 'balance' | 'tier'>[],
) => {
  if (!rows.length) return;

  const values = rows.map(
    (row) =>
      sql`(${row.programId}, ${row.ownerType}, ${row.ownerId}, ${row.balance}::bigint, ${row.tier}::text)`,
  );

  await tx.execute(sql`
    update ${loyaltyBalances} as b set balance = v.balance, tier = v.tier
    from (values ${sql.join(values, sql`, `)}) as v(program_id, owner_type, owner_id, balance, tier)
    where b.program_id = v.program_id and b.owner_type = v.owner_type and b.owner_id = v.owner_id
  `);
};

/** What an owner has in a programme where nothing was written: zeros, and the starting tier. */
export const zeroRow = (program: ProgramRow, owner: Owner) => ({
  programId: program.id,
  ownerType: owner.ownerType,
  ownerId: owner.ownerId,
  balance: 0,
  earnedLifetime: 0,
  tier: startingTier(program),
  lastActivityAt: null,
});

import type { MsdCheckRow, MsdSyncAction } from '@erxes/core-contract';
import { type Db, organizations } from '@erxes/core-db';
import { currencyDigits } from '@erxes/plugin-sdk/integrations';
import { oneRow } from '~/lib/rows';

/** A row a check found, with what syncing it does. */
export interface Planned {
  row: MsdCheckRow;
  apply: (tx: Db) => Promise<unknown>;
}

/** What a check found: the rows each sync action takes, and how many match. */
export type Plan = Record<MsdSyncAction, Planned[]> & { matched: number };

export const emptyPlan = (): Plan => ({ create: [], update: [], delete: [], matched: 0 });

/** The organisation's currency and time zone. */
export const orgMoney = async (tx: Db) =>
  oneRow(
    await tx
      .select({ currency: organizations.currency, timezone: organizations.timezone })
      .from(organizations),
  );

/** An amount in minor units as the decimal a person reads. */
export const decimal = (amount: number | null, currency: string) =>
  amount === null ? null : amount / 10 ** currencyDigits(currency);

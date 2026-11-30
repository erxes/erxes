import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** One transaction of one storage: row level security shows it only that storage's rows. */
export type Tx = NodePgDatabase;

/**
 * One storage's transactions, run one at a time in admission order. After `close` every call
 * rejects, and close waits for the calls underway.
 */
export interface StorageDatabase {
  /** Takes what the storage needs to write (its lease) and creates its rows the first time. */
  acquire(): Promise<void>;
  /** Reads in one transaction that sees each statement's committed state. */
  read<T>(run: (tx: Tx) => Promise<T>): Promise<T>;
  /** Reads in one transaction that sees one committed state throughout. */
  snapshot<T>(run: (tx: Tx) => Promise<T>): Promise<T>;
  /** Writes in one transaction, rejecting when the storage may not write. */
  write<T>(run: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

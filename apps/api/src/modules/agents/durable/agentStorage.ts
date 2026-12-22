import type { Context } from '@earendil-works/chord/context';
import type {
  CommitResult,
  ConversationId,
  ConversationQuery,
  Cursor,
  DocumentAddress,
  DocumentId,
  DocumentPoint,
  DocumentQuery,
  EntryId,
  EntryQuery,
  Id,
  Seq,
  Storage,
  StorageWrite,
  SubmissionId,
  SubmissionQuery,
  TaskId,
  TaskQuery,
} from '@earendil-works/pi-durable';
import { schema } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { repeatWhile } from '~/lib/sequence';
import { checkBatch } from './checks';
import type { StorageDatabase, Tx } from './database';
import { findDocument, materializeDocument, scanDocuments } from './documents';
import {
  readConversation,
  readCounters,
  readEntry,
  readLatestHeadMarker,
  readSubmission,
  readTask,
  scanConversations,
  scanEntries,
  scanSubmissions,
  scanTasks,
  submissionById,
  submissionByRequest,
} from './reads';
import { isId, seqFrom } from './records';
import { logger } from '~/logger';
import { dispatchReplies } from '~/modules/assistant/replyAlerts';
import { isReply, nextIdAfter, writeBatch } from './writes';

/** Stores `batches` in `tx`, each with its own seq, up to the first one pi's checks refuse. */
const storeBatches = async (
  tx: Tx,
  batches: readonly (readonly StorageWrite[])[],
  nextId: number,
) => {
  const counters = await readCounters(tx);
  const seqs: Seq[] = [];
  let refused: unknown;
  let next = Math.max(counters.nextId, nextId);

  await repeatWhile(batches.length, async () => {
    const writes = batches[seqs.length];

    if (!writes) return false;

    const checked = await checkBatch(tx, writes);

    if ('refused' in checked) {
      refused = checked.refused;

      return false;
    }

    const seq = seqFrom(counters.nextSeq + seqs.length);

    await writeBatch(tx, writes, checked.actions, seq);
    seqs.push(seq);
    next = nextIdAfter(writes, next);

    return true;
  });

  if (seqs.length) {
    await tx
      .update(schema.agentDurableMetadata)
      .set({ nextId: next, nextSeq: counters.nextSeq + seqs.length })
      .where(eq(schema.agentDurableMetadata.singleton, 1));
  }

  return { seqs, refused, next };
};

/**
 * pi-durable's `Storage` in core's `core_agent_*` tables, for one agent conversation's storage key.
 * Many storages share the tables; each transaction of its database sees only its own rows.
 */
export class AgentStorage implements Storage {
  private closed = false;

  private constructor(
    private readonly database: StorageDatabase,
    private nextId: number,
  ) {}

  /** Opens `database` as a storage, which takes its lease. Closes it when that fails. */
  static async open(database: StorageDatabase) {
    try {
      await database.acquire();

      const { nextId } = await database.read(readCounters);

      return new AgentStorage(database, nextId);
    } catch (error) {
      await database.close().catch(() => undefined);
      throw error;
    }
  }

  /**
   * Stores `batches` in one transaction, each with its own seq, checked against what the ones
   * before it left. The first one pi's checks refuse ends it, and the ones before it commit; a
   * failed query rolls them all back. `receive` runs once the transaction committed.
   */
  async commit(
    batches: readonly (readonly StorageWrite[])[],
    receive: (index: number, seq: Seq) => void,
    _context: Context,
  ): Promise<CommitResult> {
    const { seqs, refused, next } = await this.database.write((tx) =>
      storeBatches(tx, batches, this.nextId),
    );

    this.nextId = Math.max(this.nextId, next);

    // The answer is committed. A failed dispatch leaves its due time for the recovery sweep.
    if (batches.slice(0, seqs.length).some((writes) => writes.some(isReply))) {
      void this.database
        .write(dispatchReplies)
        .catch((error: unknown) =>
          logger.warn({ err: error }, 'Assistant reply dispatch deferred to recovery'),
        );
    }

    for (const [index, seq] of seqs.entries()) receive(index, seq);

    return refused === undefined ? { stored: seqs.length } : { stored: seqs.length, refused };
  }

  async mintId<I extends Id<string>>(): Promise<I> {
    const id = this.nextId;

    if (this.closed) throw new Error('The agent storage is closed');

    if (!isId<I>(id)) throw new Error('ID space is exhausted');

    this.nextId += 1;

    return id;
  }

  conversation(id: ConversationId, _context: Context) {
    return this.database.read((tx) => readConversation(tx, id));
  }

  scanConversations(
    query: ConversationQuery,
    limit: number,
    cursor: Cursor | undefined,
    _context: Context,
  ) {
    return this.database.read((tx) => scanConversations(tx, query, limit, cursor));
  }

  entry(id: EntryId, context: Context): ReturnType<Storage['entry']>;
  entry(
    conversationId: ConversationId,
    id: EntryId,
    context: Context,
  ): ReturnType<Storage['entry']>;
  entry(first: EntryId | ConversationId, second: EntryId | Context, _context?: Context) {
    if (typeof second !== 'number') return this.database.read((tx) => readEntry(tx, first));

    return this.database.read((tx) => readEntry(tx, second, first));
  }

  findLatestHeadMarker(
    conversationId: ConversationId,
    atOrBeforeEntryId: EntryId | undefined,
    _context: Context,
  ) {
    return this.database.read((tx) => readLatestHeadMarker(tx, conversationId, atOrBeforeEntryId));
  }

  scanEntries(query: EntryQuery, limit: number, cursor: Cursor | undefined, _context: Context) {
    return this.database.read((tx) => scanEntries(tx, query, limit, cursor));
  }

  task(id: TaskId, _context: Context) {
    return this.database.read((tx) => readTask(tx, id));
  }

  scanTasks(query: TaskQuery, limit: number, cursor: Cursor | undefined, _context: Context) {
    return this.database.read((tx) => scanTasks(tx, query, limit, cursor));
  }

  submission(id: SubmissionId, _context: Context) {
    return this.database.read((tx) => readSubmission(tx, submissionById(id)));
  }

  scanSubmissions(
    query: SubmissionQuery,
    limit: number,
    cursor: Cursor | undefined,
    _context: Context,
  ) {
    return this.database.read((tx) => scanSubmissions(tx, query, limit, cursor));
  }

  submissionByRequest(conversationId: ConversationId, requestId: string, _context: Context) {
    return this.database.read((tx) =>
      readSubmission(tx, submissionByRequest(conversationId, requestId)),
    );
  }

  findDocument(address: DocumentAddress, at: DocumentPoint, _context: Context) {
    return this.database.read((tx) => findDocument(tx, address, at));
  }

  /** The record and its revisions read in one snapshot: a commit between them can replace the base. */
  document(id: DocumentId, at: DocumentPoint, _context: Context) {
    return this.database.snapshot((tx) => materializeDocument(tx, id, at));
  }

  scanDocuments(
    query: DocumentQuery,
    limit: number,
    cursor: Cursor | undefined,
    _context: Context,
  ) {
    return this.database.read((tx) => scanDocuments(tx, query, limit, cursor));
  }

  /** Waits for the reads and commits underway, then gives the lease back. */
  close(_context: Context) {
    this.closed = true;

    return this.database.close();
  }
}

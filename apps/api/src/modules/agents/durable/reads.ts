import {
  type ConversationId,
  type ConversationQuery,
  type ConversationRecord,
  type Cursor,
  type EntryId,
  type EntryQuery,
  type ScanOrder,
  StorageRequestError,
  type SubmissionQuery,
  type TaskQuery,
} from '@earendil-works/pi-durable';
import { schema } from '@erxes/core-db';
import { and, asc, desc, eq, gt, gte, isNotNull, lt, lte, or, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Tx } from './database';
import {
  ConversationText,
  encodeIndexed,
  EntryText,
  isHeadMarker,
  pageOf,
  scanStart,
  seqFrom,
  SubmissionText,
  TaskText,
} from './records';

const {
  agentConversations: conversations,
  agentEntries: entries,
  agentTasks: tasks,
  agentSubmissions: submissions,
} = schema;

const equals = (column: PgColumn, value: string | number | boolean | undefined) =>
  value === undefined ? undefined : eq(column, value);

/** The ids a scan still has to return after `after`, in `order`. */
const past = (column: PgColumn, order: ScanOrder, after: number | undefined) => {
  if (after === undefined) return undefined;

  return order === 'ascending' ? gt(column, after) : lt(column, after);
};

const inOrder = (column: PgColumn, order: ScanOrder) =>
  order === 'ascending' ? asc(column) : desc(column);

export const readConversation = async (tx: Tx, id: number) => {
  const [row] = await tx
    .select({ record: conversations.record })
    .from(conversations)
    .where(eq(conversations.id, id));

  return row && ConversationText.parse(row.record);
};

const knownConversation = async (tx: Tx, id: number) => {
  const conversation = await readConversation(tx, id);

  if (!conversation) throw new StorageRequestError(`Unknown conversation: ${id}`);

  return conversation;
};

/** One conversation of a line, and the newest entry of it the line shows, when it is a fork's source. */
interface Visible {
  conversationId: number;
  upper: number | undefined;
}

/**
 * The conversations whose entries `conversation` shows: itself, then the source it forked from up
 * to the fork's entry, and so on, each shown no further than `upper`.
 */
const lineOf = async (
  tx: Tx,
  conversation: ConversationRecord,
  upper: number | undefined,
  line: readonly Visible[] = [],
): Promise<readonly Visible[]> => {
  const shown = [...line, { conversationId: conversation.id, upper }];
  const { parent } = conversation;

  if (!parent) return shown;

  const source = await readConversation(tx, parent.conversationId);

  if (!source) throw new Error(`Conversation ${conversation.id} forks a missing conversation`);

  return lineOf(tx, source, upper === undefined ? parent.at : Math.min(upper, parent.at), shown);
};

/** The entries a line shows. Ids grow with time, so they order its entries across forks. */
const shownBy = (line: readonly Visible[]) =>
  or(
    ...line.map(({ conversationId, upper }) =>
      and(
        eq(entries.conversationId, conversationId),
        upper === undefined ? undefined : lte(entries.id, upper),
      ),
    ),
  );

/** An entry, and when `conversationId` is given, only when that conversation shows it. */
export const readEntry = async (tx: Tx, id: number, conversationId?: number) => {
  const line =
    conversationId === undefined
      ? undefined
      : await lineOf(tx, await knownConversation(tx, conversationId), undefined);

  const [row] = await tx
    .select({ record: entries.record, commitSeq: entries.commitSeq })
    .from(entries)
    .where(eq(entries.id, id));

  if (!row) return undefined;

  const entry = EntryText.parse(row.record);
  const shown = line?.find((visible) => visible.conversationId === entry.conversationId);

  if (line && (!shown || (shown.upper !== undefined && entry.id > shown.upper))) return undefined;

  return { entry, commitSeq: seqFrom(row.commitSeq) };
};

export const readLatestHeadMarker = async (
  tx: Tx,
  conversationId: ConversationId,
  atOrBefore: EntryId | undefined,
) => {
  const line = await lineOf(tx, await knownConversation(tx, conversationId), atOrBefore);

  const [row] = await tx
    .select({ record: entries.record })
    .from(entries)
    .where(and(isNotNull(entries.head), shownBy(line)))
    .orderBy(desc(entries.id))
    .limit(1);

  const entry = row && EntryText.parse(row.record);

  return entry && isHeadMarker(entry) ? entry : undefined;
};

export const scanEntries = async (
  tx: Tx,
  query: EntryQuery,
  limit: number,
  cursor: Cursor | undefined,
) => {
  const line = await lineOf(
    tx,
    await knownConversation(tx, query.conversationId),
    query.maxEntryId,
  );

  const { order, after } = scanStart(query.order, cursor, 'descending');

  const rows = await tx
    .select({ record: entries.record })
    .from(entries)
    .where(
      and(
        shownBy(line),
        query.minEntryId === undefined ? undefined : gte(entries.id, query.minEntryId),
        past(entries.id, order, after),
      ),
    )
    .orderBy(inOrder(entries.id, order))
    .limit(limit + 1);

  return pageOf(
    rows.map((row) => EntryText.parse(row.record)),
    limit,
    order,
  );
};

export const scanConversations = async (
  tx: Tx,
  query: ConversationQuery,
  limit: number,
  cursor: Cursor | undefined,
) => {
  const { order, after } = scanStart(query.order, cursor, 'ascending');

  const rows = await tx
    .select({ record: conversations.record })
    .from(conversations)
    .where(
      and(
        past(conversations.id, order, after),
        equals(conversations.ownerConversationId, query.ownerConversationId),
        equals(conversations.ownerTaskId, query.ownerTaskId),
      ),
    )
    .orderBy(inOrder(conversations.id, order))
    .limit(limit + 1);

  return pageOf(
    rows.map((row) => ConversationText.parse(row.record)),
    limit,
    order,
  );
};

export const readTask = async (tx: Tx, id: number) => {
  const [row] = await tx.select({ record: tasks.record }).from(tasks).where(eq(tasks.id, id));

  return row && TaskText.parse(row.record);
};

export const scanTasks = async (
  tx: Tx,
  query: TaskQuery,
  limit: number,
  cursor: Cursor | undefined,
) => {
  const { order, after } = scanStart(query.order, cursor, 'ascending');

  const filters: (SQL | undefined)[] = [
    past(tasks.id, order, after),
    equals(tasks.conversationId, query.conversationId),
    equals(tasks.kind, query.kind === undefined ? undefined : encodeIndexed(query.kind)),
    equals(tasks.status, query.status),
    equals(tasks.abortRequested, query.abortRequested),
    equals(tasks.background, query.background),
  ];

  const rows = await tx
    .select({ record: tasks.record })
    .from(tasks)
    .where(and(...filters))
    .orderBy(inOrder(tasks.id, order))
    .limit(limit + 1);

  return pageOf(
    rows.map((row) => TaskText.parse(row.record)),
    limit,
    order,
  );
};

export const readSubmission = async (tx: Tx, where: SQL | undefined) => {
  const [row] = await tx.select({ record: submissions.record }).from(submissions).where(where);

  return row && SubmissionText.parse(row.record);
};

export const submissionById = (id: number) => eq(submissions.id, id);

export const submissionByRequest = (conversationId: ConversationId, requestId: string) =>
  and(
    eq(submissions.conversationId, conversationId),
    eq(submissions.requestId, encodeIndexed(requestId)),
  );

export const scanSubmissions = async (
  tx: Tx,
  query: SubmissionQuery,
  limit: number,
  cursor: Cursor | undefined,
) => {
  const { order, after } = scanStart(query.order, cursor, 'ascending');

  const rows = await tx
    .select({ record: submissions.record })
    .from(submissions)
    .where(
      and(
        past(submissions.id, order, after),
        equals(submissions.conversationId, query.conversationId),
        equals(submissions.status, query.status),
      ),
    )
    .orderBy(inOrder(submissions.id, order))
    .limit(limit + 1);

  return pageOf(
    rows.map((row) => SubmissionText.parse(row.record)),
    limit,
    order,
  );
};

/** The metadata's counters: the next id to mint and the next commit's seq. */
export const readCounters = async (tx: Tx) => {
  const [row] = await tx
    .select({
      nextId: schema.agentDurableMetadata.nextId,
      nextSeq: schema.agentDurableMetadata.nextSeq,
    })
    .from(schema.agentDurableMetadata)
    .where(eq(schema.agentDurableMetadata.singleton, 1));

  if (!row) throw new Error('The agent storage has no metadata row');

  return row;
};

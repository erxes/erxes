import type { Op } from '@earendil-works/chord/delta';
import type { JsonValue } from '@earendil-works/chord/json';
import {
  type ConversationRecord,
  type Cursor,
  type DocumentAddress,
  type DocumentCreate,
  type DocumentPoint,
  type DocumentRecord,
  type EntryId,
  type EntryRecord,
  type Id,
  type JsonObject,
  type Page,
  type ScanOrder,
  type Seq,
  StorageRequestError,
  type SubmissionRecord,
  type TaskRecord,
} from '@earendil-works/pi-durable';
import { z } from 'zod';

/** A task as storage keeps it: pi's own types for its input, checkpoint and result. */
export type AnyTask = TaskRecord<JsonValue, JsonValue, JsonValue>;

/** An entry that starts a context, as `findLatestHeadMarker` answers. */
export type HeadMarker = EntryRecord & { readonly head: EntryId };

const json = z.string().transform((text): unknown => JSON.parse(text));

/**
 * A record column: JSON text that pi wrote, checked for the fields storage itself reads. The rest is
 * pi's, which storage keeps as it came (`Storage` trusts its Session for what records hold).
 */
const recordOf = <T>(fields: z.ZodType) =>
  json.pipe(z.custom<T>((value) => fields.safeParse(value).success));

const whole = z.number().int();
const identity = z.looseObject({ id: whole });
const owned = identity.extend({ conversationId: whole });

export const ConversationText = recordOf<ConversationRecord>(identity);
export const EntryText = recordOf<EntryRecord>(owned.extend({ kind: z.string() }));

export const TaskText = recordOf<AnyTask>(
  owned.extend({ kind: z.string(), state: z.looseObject({ status: z.string() }) }),
);

export const SubmissionText = recordOf<SubmissionRecord>(owned.extend({ status: z.string() }));

export const DocumentText = recordOf<DocumentRecord>(
  identity.extend({
    kind: z.string(),
    createdAt: whole,
    scope: z.looseObject({ kind: z.string() }),
  }),
);

/** A document revision's content: a whole base, or the Chord operations of a delta. */
export const BaseText = recordOf<JsonObject>(z.record(z.string(), z.unknown()));
export const OpsText = recordOf<readonly Op[]>(z.array(z.unknown()));

export const encodeJson = (value: unknown) => JSON.stringify(value);

/** Indexed strings are stored JSON-encoded, so lone UTF-16 surrogates stay lossless. */
export const encodeIndexed = (value: string) => JSON.stringify(value);

/** Whether a counted number can be pi's id of kind `I`. */
export const isId = <I extends Id<string>>(value: number | I): value is I =>
  Number.isSafeInteger(value);

const isSeq = (value: number): value is Seq => Number.isSafeInteger(value);

/** A stored or counted number as a commit's seq. */
export const seqFrom = (value: number): Seq => {
  if (isSeq(value)) return value;

  throw new Error(`${value} is not a commit seq`);
};

export const isHeadMarker = (entry: EntryRecord): entry is HeadMarker => entry.head !== undefined;

const isOrder = (value: unknown): value is ScanOrder =>
  value === 'ascending' || value === 'descending';

/**
 * Where a scan starts. A cursor continues in the order it carries; a query that asks for another
 * order is refused, and a malformed order or cursor is an invalid request, never a default.
 */
export const scanStart = (requested: unknown, cursor: Cursor | undefined, fallback: ScanOrder) => {
  if (requested !== undefined && !isOrder(requested)) {
    throw new StorageRequestError(`Invalid scan order: ${JSON.stringify(requested)}`);
  }

  if (cursor === undefined) return { order: requested ?? fallback, after: undefined };

  const { after, order: stored } = cursor;

  if (typeof after !== 'number' || !Number.isSafeInteger(after)) {
    throw new StorageRequestError('Invalid storage cursor');
  }

  if (stored !== undefined && !isOrder(stored)) {
    throw new StorageRequestError('Invalid storage cursor');
  }

  const order = stored ?? fallback;

  if (requested !== undefined && requested !== order) {
    throw new StorageRequestError(
      `The cursor continues a ${order} scan; the query asks for ${requested}`,
    );
  }

  return { order, after };
};

/** A document scan's cursor, which carries no order. */
export const cursorAfter = (cursor: Cursor | undefined) => {
  const after = cursor?.after;

  if (after === undefined) return undefined;

  if (typeof after !== 'number' || !Number.isSafeInteger(after)) {
    throw new StorageRequestError('Invalid storage cursor');
  }

  return after;
};

/** The first `limit` of `values`, which holds one more when there is a next page. */
export const pageOf = <T extends { readonly id: number }>(
  values: readonly T[],
  limit: number,
  order?: ScanOrder,
): Page<T, Cursor> => {
  const items = values.slice(0, limit);
  const last = items.at(-1);

  if (values.length <= limit || !last) return { items };

  return { items, next: order ? { after: last.id, order } : { after: last.id } };
};

/** A document scope as its `scope_kind` and `owner_id` columns. */
export const scopeColumns = (scope: DocumentRecord['scope']) => {
  switch (scope.kind) {
    case 'session':
      return { scopeKind: scope.kind, ownerId: 0 };
    case 'conversation':
      return { scopeKind: scope.kind, ownerId: scope.conversationId };
    case 'task':
      return { scopeKind: scope.kind, ownerId: scope.taskId };
  }
};

/** A document address as its indexed columns. */
export const addressParts = (address: DocumentAddress | DocumentCreate | DocumentRecord) => ({
  kind: encodeIndexed(address.kind),
  ...scopeColumns(address.scope),
  family: address.key === undefined ? (0 as const) : (1 as const),
  keyValue: encodeIndexed(address.key ?? ''),
});

/** One string per document address. */
export const addressKey = (address: DocumentAddress | DocumentCreate | DocumentRecord) => {
  const parts = addressParts(address);

  return JSON.stringify([parts.kind, parts.scopeKind, parts.ownerId, parts.family, parts.keyValue]);
};

export const isAliveAt = (record: DocumentRecord, at: DocumentPoint) => {
  if (at === 'current') return record.retiredAt === undefined;

  return record.createdAt <= at && (record.retiredAt === undefined || at < record.retiredAt);
};

/** A document that keeps only its current state: its revisions go at each new base and at retirement. */
export const isCurrentOnly = (record: DocumentRecord) =>
  record.scope.kind !== 'conversation' || record.history === 'latest';

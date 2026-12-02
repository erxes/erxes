import { apply } from '@earendil-works/chord/delta';
import {
  type Cursor,
  type DocumentAddress,
  type DocumentCreate,
  type DocumentPoint,
  type DocumentQuery,
  type DocumentRecord,
  type StoredDocument,
  StorageRequestError,
} from '@earendil-works/pi-durable';
import { schema } from '@erxes/core-db';
import { and, asc, desc, eq, gt, isNull, lte, or } from 'drizzle-orm';
import type { Tx } from './database';
import {
  addressParts,
  BaseText,
  cursorAfter,
  DocumentText,
  encodeIndexed,
  isAliveAt,
  isCurrentOnly,
  OpsText,
  pageOf,
  scopeColumns,
} from './records';

const { agentDocuments: documents, agentDocumentRevisions: revisions } = schema;

const atAddress = (address: DocumentAddress | DocumentCreate | DocumentRecord) => {
  const parts = addressParts(address);

  return and(
    eq(documents.kind, parts.kind),
    eq(documents.scopeKind, parts.scopeKind),
    eq(documents.ownerId, parts.ownerId),
    eq(documents.family, parts.family),
    eq(documents.keyValue, parts.keyValue),
  );
};

/** The incarnations alive at `at`. */
const aliveAt = (at: DocumentPoint) =>
  at === 'current'
    ? isNull(documents.retiredAt)
    : and(
        lte(documents.createdAt, at),
        or(isNull(documents.retiredAt), gt(documents.retiredAt, at)),
      );

export const readDocumentRecord = async (tx: Tx, id: number) => {
  const [row] = await tx
    .select({ record: documents.record })
    .from(documents)
    .where(eq(documents.id, id));

  return row && DocumentText.parse(row.record);
};

export const findDocument = async (tx: Tx, address: DocumentAddress, at: DocumentPoint) => {
  const [row] = await tx
    .select({ record: documents.record })
    .from(documents)
    .where(and(atAddress(address), aliveAt(at)))
    .orderBy(desc(documents.createdAt))
    .limit(1);

  return row && DocumentText.parse(row.record);
};

/** The current incarnation's id at a document's address, if one is current. */
export const currentDocumentId = async (
  tx: Tx,
  address: DocumentAddress | DocumentCreate | DocumentRecord,
) => {
  const [row] = await tx
    .select({ id: documents.id })
    .from(documents)
    .where(and(atAddress(address), isNull(documents.retiredAt)))
    .limit(1);

  return row?.id;
};

export const scanDocuments = async (
  tx: Tx,
  query: DocumentQuery,
  limit: number,
  cursor: Cursor | undefined,
) => {
  const scope = scopeColumns(query.scope);
  const after = cursorAfter(cursor);

  const rows = await tx
    .select({ record: documents.record })
    .from(documents)
    .where(
      and(
        eq(documents.scopeKind, scope.scopeKind),
        eq(documents.ownerId, scope.ownerId),
        after === undefined ? undefined : gt(documents.id, after),
        query.kind === undefined ? undefined : eq(documents.kind, encodeIndexed(query.kind)),
        aliveAt(query.at),
      ),
    )
    .orderBy(asc(documents.id))
    .limit(limit + 1);

  return pageOf(
    rows.map((row) => DocumentText.parse(row.record)),
    limit,
  );
};

const REVISION = {
  seq: revisions.seq,
  kind: revisions.kind,
  version: revisions.version,
  content: revisions.content,
};

/** The newest base at or before `upper`, and the deltas after it. */
const revisionsOf = async (tx: Tx, id: number, upper: number) => {
  const [base] = await tx
    .select(REVISION)
    .from(revisions)
    .where(and(eq(revisions.documentId, id), eq(revisions.kind, 'base'), lte(revisions.seq, upper)))
    .orderBy(desc(revisions.seq))
    .limit(1);

  if (!base) throw new Error(`Document ${id} is missing a required base`);

  const tail = await tx
    .select(REVISION)
    .from(revisions)
    .where(
      and(eq(revisions.documentId, id), gt(revisions.seq, base.seq), lte(revisions.seq, upper)),
    )
    .orderBy(asc(revisions.seq));

  return { base, tail };
};

/** One incarnation's value at `at`: its base then its deltas, in one committed state of `tx`. */
export const materializeDocument = async (
  tx: Tx,
  id: number,
  at: DocumentPoint,
): Promise<StoredDocument | undefined> => {
  const record = await readDocumentRecord(tx, id);

  if (!record) return undefined;

  if (at !== 'current' && isCurrentOnly(record)) {
    throw new StorageRequestError(`Document ${id} does not retain historical content`);
  }

  if (!isAliveAt(record, at)) return undefined;

  const { base, tail } = await revisionsOf(tx, id, at === 'current' ? Number.MAX_SAFE_INTEGER : at);

  const value = tail.reduce((current, revision) => {
    if (revision.kind !== 'delta' || revision.version !== base.version) {
      throw new Error(`Document ${id} crosses a stored version boundary without a base`);
    }

    return apply(current, OpsText.parse(revision.content));
  }, BaseText.parse(base.content));

  return { record, version: base.version, value, deltasSinceBase: tail.length };
};

/** The version of a document's newest revision. */
export const latestVersion = async (tx: Tx, id: number) => {
  const [row] = await tx
    .select({ version: revisions.version })
    .from(revisions)
    .where(eq(revisions.documentId, id))
    .orderBy(desc(revisions.seq))
    .limit(1);

  return row?.version;
};

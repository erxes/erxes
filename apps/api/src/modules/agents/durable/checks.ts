import type {
  DocumentContent,
  DocumentCopySource,
  DocumentCreate,
  StorageWrite,
} from '@earendil-works/pi-durable';
import { schema } from '@erxes/core-db';
import { DrizzleQueryError, inArray } from 'drizzle-orm';
import { inOrder } from '~/lib/sequence';
import type { Tx } from './database';
import {
  currentDocumentId,
  latestVersion,
  materializeDocument,
  readDocumentRecord,
} from './documents';
import { addressKey } from './records';

/** What one commit batch does to one document. */
export interface DocumentAction {
  create?: DocumentCreate;
  content?: DocumentContent;
  copy?: DocumentCopySource;
  retire: boolean;
}

export type DocumentActions = Map<number, DocumentAction>;

/** The record kinds that share pi's one id space. */
export type RecordType = typeof schema.agentRecordIds.$inferInsert.recordType;

/** The id a write claims in pi's one id space across its record types. */
const claimOf = (write: StorageWrite): { id: number; type: RecordType }[] => {
  switch (write.type) {
    case 'conversation':
    case 'entry':
    case 'task':
    case 'submission':
      return [{ id: write.value.id, type: write.type }];
    case 'document.create':
    case 'document.copy':
      return [{ id: write.record.id, type: 'document' }];
    case 'document.change':
    case 'document.retire':
      return [];
  }
};

/** Conversations, entries and documents are written once; tasks and submissions are replaced. */
const ONCE = new Set<RecordType>(['conversation', 'entry', 'document']);

const checkIds = async (tx: Tx, writes: readonly StorageWrite[]) => {
  const claims = writes.flatMap(claimOf);

  if (!claims.length) return;

  const { agentRecordIds: ids } = schema;

  const rows = await tx
    .select({ id: ids.id, type: ids.recordType })
    .from(ids)
    .where(
      inArray(
        ids.id,
        claims.map((claim) => claim.id),
      ),
    );

  const stored = new Map(rows.map((row) => [row.id, row.type]));
  const claimed = new Map<number, RecordType>();

  for (const { id, type } of claims) {
    const existing = stored.get(id);
    const earlier = claimed.get(id);

    if (ONCE.has(type) && existing !== undefined)
      throw new Error(`ID ${id} already belongs to ${existing}`);

    if (ONCE.has(type) && earlier !== undefined)
      throw new Error(`ID ${id} is written more than once`);

    if (existing !== undefined && existing !== type)
      throw new Error(`ID ${id} already belongs to ${existing}`);

    if (earlier !== undefined && earlier !== type)
      throw new Error(`ID ${id} is written as two record types`);

    claimed.set(id, type);
  }
};

const actionOf = (actions: DocumentActions, id: number) => {
  const action = actions.get(id) ?? { retire: false };

  actions.set(id, action);

  return action;
};

const oneContent = (id: number, action: DocumentAction, creates: boolean) => {
  if ((creates && action.create) || action.content || action.copy) {
    throw new Error(`Document ${id} has more than one content command`);
  }
};

/** What each document of a batch goes through; a batch that does two of a kind to one is refused. */
const documentActions = (writes: readonly StorageWrite[]) => {
  const actions: DocumentActions = new Map();

  for (const write of writes) {
    switch (write.type) {
      case 'document.create': {
        const action = actionOf(actions, write.record.id);

        oneContent(write.record.id, action, true);
        action.create = write.record;
        action.content = write.content;
        break;
      }

      case 'document.copy': {
        const action = actionOf(actions, write.record.id);

        oneContent(write.record.id, action, true);
        action.create = write.record;
        action.copy = write.source;
        break;
      }

      case 'document.change': {
        const action = actionOf(actions, write.id);

        oneContent(write.id, action, false);
        action.content = write.content;
        break;
      }

      case 'document.retire': {
        const action = actionOf(actions, write.id);

        if (action.retire) throw new Error(`Document ${write.id} is retired more than once`);

        action.retire = true;
        break;
      }

      default:
        break;
    }
  }

  return actions;
};

/** Each document exists unless created, is not retired, changes from its stored version, and keeps one current incarnation per address. */
const checkDocuments = async (tx: Tx, actions: DocumentActions) => {
  const live = new Map<string, number>();

  await inOrder(actions, async ([id, action]) => {
    if (action.copy && actions.has(action.copy.id)) {
      throw new Error(`Document copy ${id} source is changed in the copy batch`);
    }

    const existing = await readDocumentRecord(tx, id);

    if (!action.create && !existing) throw new Error(`Unknown document: ${id}`);

    if (action.create && existing) throw new Error(`Document ${id} already exists`);

    if (existing?.retiredAt !== undefined) throw new Error(`Document ${id} is retired`);

    if (action.content?.kind === 'delta') {
      const previous = await latestVersion(tx, id);

      if (previous === undefined) throw new Error(`Document ${id} delta has no base`);

      if (previous !== action.content.version) {
        throw new Error(`Document ${id} version transition requires a base`);
      }
    }

    const record = action.create ?? existing;

    if (!record) throw new Error(`Unknown document: ${id}`);

    const key = addressKey(record);
    const count = live.get(key) ?? ((await currentDocumentId(tx, record)) === undefined ? 0 : 1);

    live.set(
      key,
      count - (action.retire && existing ? 1 : 0) + (action.create && !action.retire ? 1 : 0),
    );
  });

  if ([...live.values()].some((count) => count > 1)) {
    throw new Error('Document address already has a current incarnation');
  }
};

/** Each copy as a base of its source's state before this batch, which may not change the source. */
const resolveCopies = (tx: Tx, actions: DocumentActions) =>
  inOrder(actions, async ([id, action]) => {
    const { copy, create } = action;

    if (!copy || !create) return;

    try {
      const stored = await materializeDocument(tx, copy.id, copy.at);

      if (!stored) throw new Error(`Fork source document ${copy.id} cannot be read`);

      const source = stored.record;

      if (
        source.scope.kind !== 'conversation' ||
        create.scope.kind !== 'conversation' ||
        source.kind !== create.kind ||
        source.key !== create.key ||
        source.history !== create.history ||
        source.fork !== create.fork
      ) {
        throw new Error(`Fork source document ${copy.id} does not match the copied record`);
      }

      action.content = { kind: 'base', version: stored.version, value: stored.value };
    } catch (error) {
      if (error instanceof DrizzleQueryError) throw error;

      throw new Error(`Document copy ${id} was rejected`, { cause: error });
    }
  });

/**
 * pi's own checks of one batch against what `tx` holds, with its copies resolved, or why they
 * refuse it. A failed query is the database's, not a refusal: it rejects the whole commit.
 */
export const checkBatch = async (
  tx: Tx,
  writes: readonly StorageWrite[],
): Promise<{ actions: DocumentActions } | { refused: unknown }> => {
  try {
    const actions = documentActions(writes);

    await checkIds(tx, writes);
    await checkDocuments(tx, actions);
    await resolveCopies(tx, actions);

    return { actions };
  } catch (error) {
    if (error instanceof DrizzleQueryError) throw error;

    return { refused: error };
  }
};

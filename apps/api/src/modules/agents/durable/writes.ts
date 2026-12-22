import type { DocumentRecord, Seq, StorageWrite } from '@earendil-works/pi-durable';
import { schema } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { inOrder } from '~/lib/sequence';
import { MEMBER_ENTRY } from '~/modules/assistant/names';
import { replyJob } from '~/modules/assistant/replyAlerts';
import { readEntry } from './reads';
import type { DocumentAction, DocumentActions, RecordType } from './checks';
import type { Tx } from './database';
import { readDocumentRecord } from './documents';
import { addressParts, encodeIndexed, encodeJson, isCurrentOnly } from './records';

const {
  agentRecordIds: ids,
  agentConversations: conversations,
  agentEntries: entries,
  agentTasks: tasks,
  agentSubmissions: submissions,
  agentDocuments: documents,
  agentDocumentRevisions: revisions,
} = schema;

const claim = (tx: Tx, id: number, recordType: RecordType) =>
  tx
    .insert(ids)
    .values({ id, recordType })
    .onConflictDoNothing({ target: [ids.storageKey, ids.id] });

/** Stores one record write; document writes go through `writeDocument`. */
const writeRecord = async (tx: Tx, write: StorageWrite, seq: Seq) => {
  switch (write.type) {
    case 'conversation': {
      const { value } = write;

      await claim(tx, value.id, 'conversation');
      await tx.insert(conversations).values({
        id: value.id,
        ownerConversationId: value.owner?.conversationId ?? null,
        ownerTaskId: value.owner?.taskId ?? null,
        record: encodeJson(value),
      });
      break;
    }

    case 'entry': {
      const { value } = write;

      await claim(tx, value.id, 'entry');
      await tx.insert(entries).values({
        id: value.id,
        conversationId: value.conversationId,
        head: value.head ?? null,
        commitSeq: seq,
        record: encodeJson(value),
      });
      break;
    }

    case 'task': {
      const { value } = write;

      const row = {
        conversationId: value.conversationId,
        kind: encodeIndexed(value.kind),
        status: value.state.status,
        abortRequested: value.abortRequested,
        background: value.background,
        record: encodeJson(value),
      };

      await claim(tx, value.id, 'task');
      await tx
        .insert(tasks)
        .values({ id: value.id, ...row })
        .onConflictDoUpdate({ target: [tasks.storageKey, tasks.id], set: row });
      break;
    }

    case 'submission': {
      const { value } = write;

      const row = {
        conversationId: value.conversationId,
        requestId: value.requestId === undefined ? null : encodeIndexed(value.requestId),
        status: value.status,
        record: encodeJson(value),
      };

      await claim(tx, value.id, 'submission');

      const [storage] = await tx
        .insert(submissions)
        .values({ id: value.id, ...row })
        .onConflictDoUpdate({ target: [submissions.storageKey, submissions.id], set: row })
        .returning({ orgId: submissions.orgId, key: submissions.storageKey });

      // Commit the delayed alert with the answer, including when another server recovered the run.
      if (
        storage &&
        value.type === 'input' &&
        value.status === 'done' &&
        value.requestId?.startsWith('assistant-reply:')
      ) {
        const threadId = storage.key.split(':').at(-1);
        const input = await readEntry(tx, value.entry);

        // A plugin can supply a request id, but only a member chat writes this entry kind.
        if (threadId && input?.entry.kind === MEMBER_ENTRY) {
          await replyJob.enqueue(tx, {
            orgId: storage.orgId,
            payload: { threadId, answer: value.answer },
            runAt: new Date(Date.now() + 5000),
          });
        }
      }

      break;
    }

    default:
      break;
  }
};

const dropRevisions = (tx: Tx, id: number) =>
  tx.delete(revisions).where(eq(revisions.documentId, id));

/** A new incarnation, stamped with the commit that creates it (and retires it, when it does both). */
const createDocument = async (tx: Tx, id: number, action: DocumentAction, seq: Seq) => {
  if (!action.create) return undefined;

  const record: DocumentRecord = {
    ...action.create,
    createdAt: seq,
    ...(action.retire ? { retiredAt: seq } : {}),
  };

  const parts = addressParts(record);

  await claim(tx, id, 'document');
  await tx.insert(documents).values({
    id,
    kind: parts.kind,
    family: parts.family,
    keyValue: parts.keyValue,
    scopeKind: parts.scopeKind,
    ownerId: parts.ownerId,
    createdAt: seq,
    retiredAt: action.retire ? seq : null,
    record: encodeJson(record),
  });

  return record;
};

/** Stores what one batch does to one document: its creation, its new content, its retirement. */
const writeDocument = async (tx: Tx, id: number, action: DocumentAction, seq: Seq) => {
  const record = (await createDocument(tx, id, action, seq)) ?? (await readDocumentRecord(tx, id));

  if (!record) throw new Error(`Unknown document: ${id}`);

  const { content } = action;

  if (content) {
    if (content.kind === 'base' && isCurrentOnly(record)) await dropRevisions(tx, id);

    await tx.insert(revisions).values({
      documentId: id,
      seq,
      kind: content.kind,
      version: content.version,
      content: encodeJson(content.kind === 'base' ? content.value : content.ops),
    });
  }

  if (!action.retire) return;

  if (!action.create) {
    const retired: DocumentRecord = { ...record, retiredAt: seq };

    await tx
      .update(documents)
      .set({ retiredAt: seq, record: encodeJson(retired) })
      .where(eq(documents.id, id));
  }

  if (isCurrentOnly(record)) await dropRevisions(tx, id);
};

/** Stores one checked batch as the commit `seq`. */
export const writeBatch = async (
  tx: Tx,
  writes: readonly StorageWrite[],
  actions: DocumentActions,
  seq: Seq,
) => {
  await inOrder(writes, (write) => writeRecord(tx, write, seq));
  await inOrder(actions, ([id, action]) => writeDocument(tx, id, action, seq));
};

/** The id after every id a batch writes. */
export const nextIdAfter = (writes: readonly StorageWrite[], nextId: number) =>
  writes.reduce((next, write) => {
    switch (write.type) {
      case 'conversation':
      case 'entry':
      case 'task':
      case 'submission':
        return Math.max(next, write.value.id + 1);
      case 'document.create':
      case 'document.copy':
        return Math.max(next, write.record.id + 1);
      case 'document.change':
      case 'document.retire':
        return next;
    }
  }, nextId);

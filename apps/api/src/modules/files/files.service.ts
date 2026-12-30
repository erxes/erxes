import type { coreContract } from '@erxes/core-contract';
import {
  actorOf,
  caller,
  type Db,
  files,
  newId,
  requestOrgId,
  sourceOf,
  withOrg,
} from '@erxes/core-db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { InferContractRouterInputs } from '@orpc/contract';
import { config } from '~/config';
import { callerCan } from '~/http/access';
import { fail, notFound } from '~/http/errors';
import { unique } from '~/lib/contacts';
import { randomToken } from '~/lib/crypto';
import { lockRows } from '~/lib/locks';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { assertStreamable, queueCloudflareMove } from './cloudflareMove';
import { fileWithUrl } from './fileColumns';
import { assertUploadAllowed, fileSettingsOf } from './fileSettings';
import { storeOf, uploadedTo, uploadStore } from './bucket';
import { linkFor } from './pluginLink';
import { canShowInline } from './storage';
import { guardDeletions } from '~/lib/deletionGuard';

type FileRow = typeof files.$inferSelect;

/** Where an upload's bytes wait until core has checked them: a fresh name per upload. */
const uploadKey = (orgId: string, id: string) => `uploads/${orgId}/${id}/${randomToken(12, 'hex')}`;

/** `<org>/<yyyy>/<mm>/<id>`: grouped by organisation and month, never from user input. */
const storageKey = (orgId: string, id: string) => {
  const now = new Date();

  return `${orgId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${id}`;
};

/** The `source` of an upload made to be an agent's file: the agent's list owns it. */
export const AGENT_FILE_SOURCE = 'agent-files';

/** The `source`, `actor_type` and `actor_id` of a file the caller stores. */
const uploadedBy = (source?: string) => {
  const who = caller();

  return { source: source ?? sourceOf(who), ...actorOf(who) };
};

/**
 * Step 1 of an upload: checks the file against the organisation's settings,
 * records it as pending and returns where to send the bytes.
 */
export const createUpload = async (
  client: Db,
  input: InferContractRouterInputs<typeof coreContract>['files']['createUpload'],
) => {
  assertUploadAllowed(await fileSettingsOf(client), input);
  assertStreamable(input);

  const id = newId();
  // The upload link writes here; the file's own key is only written by core, after checking.
  const key = uploadKey(requestOrgId(), id);
  const expiresIn = config.files.linkTtlSeconds;

  const store = await uploadStore(client);

  const target = await store.bytes.uploadTarget(key, {
    contentType: input.contentType,
    size: input.size,
    expiresIn,
  });

  const row = oneRow(
    await client
      .insert(files)
      .values({
        id,
        key,
        storage: store.name,
        name: input.name,
        contentType: input.contentType,
        size: input.size,
        status: 'pending',
        public: input.public ?? false,
        ...uploadedBy(input.agentFile ? AGENT_FILE_SOURCE : undefined),
      })
      .returning(fileWithUrl),
  );

  return {
    file: row,
    upload: {
      method: 'PUT' as const,
      url: target.url,
      headers: target.headers,
      expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    },
  };
};

const findFile = async (client: Db, id: string) => {
  const [row] = await client.select(fileWithUrl).from(files).where(eq(files.id, id)).limit(1);

  if (!row) {
    throw notFound('File');
  }

  return row;
};

const isUploader = (row: FileRow) => {
  const { actorType, actorId } = actorOf(caller());

  return row.actorType === actorType && row.actorId === actorId;
};

/**
 * Step 2: once the bytes are sent, core checks them and promotes exactly
 * those bytes to the file's own key, then marks it ready. The row is locked:
 * a second completion waits and returns the ready file (one audit entry), and
 * the cleanup of unfinished uploads can't take a file being completed.
 */
export const completeUpload = async (client: Db, id: string) => {
  await lockRows(client, 'core_files', [id]);

  const row = await findFile(client, id);

  if (!isUploader(row) || row.status === 'deleting') {
    throw notFound('File');
  }

  if (row.status === 'ready') {
    return row;
  }

  const store = await uploadedTo(client, row.storage);
  const stored = await store.stat(row.key);

  if (!stored) {
    throw fail('UPLOAD_INCOMPLETE', 'The file has not been uploaded yet');
  }

  if (stored.size !== row.size) {
    await store.remove(row.key);
    throw fail(
      'UPLOAD_INCOMPLETE',
      'The uploaded file does not match the declared size; upload it again',
    );
  }

  const finalKey = storageKey(requestOrgId(), id);

  try {
    await store.promote(row.key, finalKey, stored);
  } catch {
    throw fail('UPLOAD_CHANGED', 'The file changed while it was being checked; upload it again');
  }

  const ready = oneRow(
    await client
      .update(files)
      .set({ status: 'ready', key: finalKey, updatedAt: sql`now()` })
      .where(and(eq(files.id, id), eq(files.status, 'pending')))
      .returning(fileWithUrl),
  );

  await recordAudit(client, {
    action: 'file.uploaded',
    targetType: 'file',
    targetId: id,
    targetLabel: row.name,
    metadata: { contentType: row.contentType, size: row.size },
  });

  await queueCloudflareMove(client, ready);

  return ready;
};

/** A ready file and a short-lived link to read it. */
export const getFile = async (client: Db, id: string) => {
  const row = await findFile(client, id);

  if (row.status === 'deleting') throw notFound('File');

  if (row.status !== 'ready') {
    return { ...row, downloadUrl: null };
  }

  return { ...row, downloadUrl: await linkFor(client, await downloadUrlOf(client, row, false)) };
};

export const downloadUrlOf = async (
  client: Db,
  row: FileRow,
  forceDownload: boolean,
  width?: number,
) =>
  (await storeOf(client, row.storage)).downloadUrl(row.key, {
    name: row.name,
    contentType: row.contentType,
    inline: !forceDownload && canShowInline(row.contentType),
    expiresIn: config.files.linkTtlSeconds,
    width,
  });

/** For `GET /files/:id/download`: the ready file in the caller's organisation. */
export const readyFile = async (client: Db, id: string) => {
  const row = await findFile(client, id);

  if (row.status !== 'ready') {
    throw notFound('File');
  }

  return row;
};

export const listFiles = async (client: Db, ids: string[]) => {
  const wanted = unique(ids);

  if (!wanted.length) {
    return { data: [] };
  }

  const rows = await client
    .select(fileWithUrl)
    .from(files)
    .where(and(eq(files.status, 'ready'), inArray(files.id, wanted)));

  const byId = new Map(rows.map((row) => [row.id, row]));

  return { data: wanted.flatMap((id) => byId.get(id) ?? []) };
};

export const readyFilesOfCaller = (client: Db, ids: string[]) => {
  const { actorType, actorId } = actorOf(caller());

  if (!ids.length || actorId === null) return Promise.resolve([]);

  return client
    .select()
    .from(files)
    .where(
      and(
        eq(files.status, 'ready'),
        inArray(files.id, unique(ids)),
        eq(files.actorType, actorType),
        eq(files.actorId, actorId),
      ),
    );
};

/** The uploader may delete a file, and so may members allowed to moderate files. */
const assertCanRemove = (row: FileRow) => {
  if (!isUploader(row) && !callerCan('files.moderate')) {
    throw fail(
      'NOT_ALLOWED',
      'Only the uploader or someone who moderates files can delete this file',
    );
  }
};

/**
 * Marks files `deleting` in one update: nothing serves them any more, and the cleanup removes
 * their bytes from storage, then the rows. Returns the ids that weren't already going. For a
 * feature that owns the files (a published report, a chat's workspace) and checked who may
 * remove them; members delete through `removeFile`.
 */
export const discardFiles = async (client: Db, ids: string[]) => {
  if (!ids.length) return [];

  const claimed = await client
    .update(files)
    .set({ status: 'deleting', updatedAt: sql`now()` })
    .where(and(inArray(files.id, unique(ids)), sql`${files.status} <> 'deleting'`))
    .returning({ id: files.id });

  return claimed.map(({ id }) => id);
};

/** `discardFiles` for one file: false when it was already going. */
export const discardFile = async (client: Db, id: string) =>
  (await discardFiles(client, [id])).length > 0;

/**
 * The uploader can delete a file; so can members allowed to moderate files.
 * The row is kept as a tombstone (`deleting`) until storage confirms the
 * bytes are gone; a failed removal is retried by the cleanup, never lost.
 */
export const removeFile = async (client: Db, id: string) => {
  const row = await findFile(client, id);

  if (row.status === 'deleting') throw notFound('File');

  assertCanRemove(row);

  await guardDeletions(client, 1, 'files');

  if (!(await discardFile(client, id))) throw notFound('File');

  if (row.status === 'ready') {
    await recordAudit(client, {
      action: 'file.deleted',
      targetType: 'file',
      targetId: id,
      targetLabel: row.name,
    });
  }

  return { ok: true as const };
};

/**
 * A file core made itself (an export): stored under core's own key and ready
 * at once — no upload link ever existed for it. Downloads go through
 * `/files/:id/download` like any other file. The bytes are written before
 * the row's own short scope: call it outside any scope.
 */
export const storeServerFile = async (
  orgId: string,
  input: { name: string; contentType: string; body: Buffer; source?: string },
) => {
  const id = newId();
  const key = storageKey(orgId, id);
  const store = await withOrg(orgId, uploadStore);

  await store.bytes.write(key, input.body, input.contentType);

  return withOrg(orgId, async (tx) => {
    // The bucket moved meanwhile: it can't have seen this file, so store it again.
    if ((await uploadStore(tx)).place !== store.place) {
      throw new Error('the organisation’s bucket changed while the file was stored');
    }

    return oneRow(
      await tx
        .insert(files)
        .values({
          id,
          key,
          storage: store.name,
          name: input.name,
          contentType: input.contentType,
          size: input.body.length,
          status: 'ready',
          ...uploadedBy(input.source),
        })
        .returning(),
    );
  });
};

/**
 * A ready file's bytes (imports read the uploaded file with it). The row is
 * read in a short scope and the bytes after it: call it outside any scope.
 */
export const readFileBytes = async (orgId: string, id: string) => {
  const { row, store } = await withOrg(orgId, async (tx) => {
    const ready = await readyFile(tx, id);

    return { row: ready, store: await storeOf(tx, ready.storage) };
  });

  return { row, body: await store.read(row.key) };
};

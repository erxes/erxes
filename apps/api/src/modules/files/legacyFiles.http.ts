import { companies, customers, files, users, withOrg, withSystem } from '@erxes/core-db';
import { BOOLEAN_STRINGS } from '@erxes/core-db/enums';
import { and, eq, inArray } from 'drizzle-orm';
import { type Request, Router } from 'express';
import { z } from 'zod';
import { config } from '~/config';
import { memberOf, sessionClaims } from '~/http/auth';
import { notFound } from '~/http/errors';
import { imageAddress } from './cloudflare';
import { canShowInline, isCoreKey, storage } from './storage';

/**
 * erxes 3.x file links, `<api>/read-file?key=<key>&width=<px>`: in records
 * and text brought over from it, and in emails it sent. They read the bucket
 * erxes 3.x wrote to, in place. Only registered public files open without sign-in.
 * Migrated avatars keep their bare keys, which normal avatar writes reject.
 * Keys of files core stored itself are refused: those go through the signed-in download.
 */
export const legacyFilesRouter = Router();

const Query = z.object({
  key: z
    .string()
    .min(1)
    .max(1024)
    // A plain object key: printable, no traversal, no leading slash.
    .regex(/^[^/\\][\x20-\x7e -￿]*$/)
    .refine((key) => !key.includes('..') && !isCoreKey(key)),
  width: z.coerce.number().int().min(1).max(4096).optional(),
  inline: z.enum(BOOLEAN_STRINGS).optional(),
  name: z.string().max(255).optional(),
});

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  txt: 'text/plain',
};

const extensionOf = (key: string) => key.split('.').pop()?.toLowerCase() ?? '';

/** As erxes 3.x judged it: the extension, or "image" anywhere in the key. */
const looksLikeImage = (key: string) =>
  ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp'].includes(extensionOf(key)) || key.includes('image');

const imageKeys = (key: string) => {
  const { driver, cloudflare } = config.files;

  if (
    driver !== 'cloudflare' ||
    !cloudflare.useCdn ||
    !looksLikeImage(key) ||
    key.split('/').includes('.')
  )
    return null;

  const prefix = `${cloudflare.r2.bucket}/`;
  const id = key.startsWith(prefix) ? key : `${prefix}${key}`;
  const bare = id.slice(prefix.length);

  return { id, aliases: bare.startsWith(prefix) ? [id] : [bare, id] };
};

/** An image erxes 3.x put in Cloudflare Images, if it is there (it kept others in R2). */
const fromImages = async (id: string, width?: number) => {
  const address = imageAddress(id, width);

  const found = await fetch(address, { method: 'HEAD', signal: AbortSignal.timeout(10_000) }).then(
    (response) => response.ok,
    () => false,
  );

  return found ? address : null;
};

const fromBucket = async (query: z.infer<typeof Query>) => {
  if (config.files.driver === 'local' || !(await storage().stat(query.key))) return null;

  const contentType = TYPES[extensionOf(query.key)] ?? 'application/octet-stream';

  return storage().downloadUrl(query.key, {
    name: query.name ?? query.key,
    contentType,
    inline: query.inline !== 'false' && canShowInline(contentType),
    expiresIn: config.files.linkTtlSeconds,
  });
};

const readable = async (req: Request, key: string, keys: string[]) => {
  const rows = await withSystem('legacy file lookup', (tx) =>
    tx
      .select({ key: files.key, public: files.public, orgId: files.orgId, status: files.status })
      .from(files)
      .where(inArray(files.key, keys)),
  );

  if (rows.some((row) => row.status !== 'ready')) return null;

  // The aliases share an image but are distinct keys in the bucket.
  const bucket = rows.some((row) => row.key === key);
  const privateRows = rows.filter((row) => !row.public);

  if (rows.length && !privateRows.length) return { bucket };

  const claims = await sessionClaims(req);

  if (
    !claims ||
    privateRows.some((row) => claims.orgId !== row.orgId) ||
    !(await memberOf(claims.orgId, claims.userId, claims.sessionVersion))
  )
    return null;

  if (privateRows.length) {
    const owned = await withOrg(claims.orgId, (tx) =>
      tx
        .select({ key: files.key })
        .from(files)
        .where(
          and(
            inArray(
              files.key,
              privateRows.map((row) => row.key),
            ),
            eq(files.status, 'ready'),
          ),
        ),
    );

    return owned.length === privateRows.length ? { bucket } : null;
  }

  const [referenced] = await withOrg(claims.orgId, (tx) =>
    tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.avatarUrl, key))
      .unionAll(tx.select({ id: companies.id }).from(companies).where(eq(companies.avatarUrl, key)))
      .unionAll(
        tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.avatarUrl, key), eq(users.kind, 'member'))),
      )
      .limit(1),
  );

  return referenced ? { bucket: true } : null;
};

legacyFilesRouter.get('/read-file', async (req, res) => {
  const query = Query.safeParse(req.query).data;

  if (!query) throw notFound('File');

  const image = imageKeys(query.key);
  const access = await readable(req, query.key, image?.aliases ?? [query.key]);

  if (!access) throw notFound('File');

  const address =
    (image && (await fromImages(image.id, query.width))) ??
    (access.bucket ? await fromBucket(query) : null);

  if (!address) throw notFound('File');

  res.setHeader('Cache-Control', 'private, no-store');
  res.redirect(302, address);
});

import { customers, files, withOrg, withSystem } from '@erxes/core-db';
import { BOOLEAN_STRINGS } from '@erxes/core-db/enums';
import { and, eq } from 'drizzle-orm';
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
 * A migrated customer avatar keeps its bare key, which normal avatar writes reject.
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

/** An image erxes 3.x put in Cloudflare Images, if it is there (it kept others in R2). */
const fromImages = async (key: string, width?: number) => {
  const { driver, cloudflare } = config.files;

  if (driver !== 'cloudflare' || !cloudflare.useCdn || !looksLikeImage(key)) return null;

  const bucket = cloudflare.r2.bucket;
  const address = imageAddress(key.startsWith(`${bucket}/`) ? key : `${bucket}/${key}`, width);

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

const readyKey = (key: string) => and(eq(files.key, key), eq(files.status, 'ready'));

const canRead = async (req: Request, key: string) => {
  const [row] = await withSystem('legacy file lookup', (tx) =>
    tx
      .select({ public: files.public, orgId: files.orgId, status: files.status })
      .from(files)
      .where(eq(files.key, key))
      .limit(1),
  );

  if (row && row.status !== 'ready') return false;

  if (row?.public) return true;

  const claims = await sessionClaims(req);

  if (
    !claims ||
    (row && claims.orgId !== row.orgId) ||
    !(await memberOf(claims.orgId, claims.userId, claims.sessionVersion))
  )
    return false;

  const [owned] = await withOrg(claims.orgId, (tx) => {
    if (row) return tx.select({ id: files.id }).from(files).where(readyKey(key)).limit(1);

    return tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.avatarUrl, key))
      .limit(1);
  });

  return Boolean(owned);
};

legacyFilesRouter.get('/read-file', async (req, res) => {
  const query = Query.safeParse(req.query).data;

  if (!query || !(await canRead(req, query.key))) throw notFound('File');

  const address = (await fromImages(query.key, query.width)) ?? (await fromBucket(query));

  if (!address) throw notFound('File');

  res.setHeader('Cache-Control', 'private, no-store');
  res.redirect(302, address);
});

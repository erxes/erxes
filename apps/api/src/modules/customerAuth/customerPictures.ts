import { CORE_API_PREFIX, CUSTOMER_PICTURE_MAX_MB } from '@erxes/core-contract';
import { type Db, files, requestOrgId, withOrg } from '@erxes/core-db';
import { EMAIL_IMAGE_TYPES } from '@erxes/core-db/emailEnums';
import { and, eq, like } from 'drizzle-orm';
import { type RequestHandler, Router } from 'express';
import { fail, notFound } from '~/http/errors';
import { coreKey } from '~/lib/coreKey';
import { hmacSha256, safeEqual } from '~/lib/crypto';
import { PICTURE_SOURCE, pictureFileId } from '~/modules/customers/customerPicture';
import { appLink } from '~/modules/email/email';
import { assertUploadAllowed, fileSettingsOf } from '~/modules/files/fileSettings';
import { downloadUrlOf, readyFile, storeServerFile } from '~/modules/files/files.service';

/**
 * A customer's picture is a file in core, whose stored address
 * (`/core/v1/files/<id>/download`) only signed-in members open. A portal shows it with a plain
 * `<img src>` on its own origin, so it gets a signed address instead: one file each, and it
 * works until the file goes.
 */
const PICTURES = `${CORE_API_PREFIX}/files/pictures/`;

const MB = 1024 * 1024;

const signatureOf = (orgId: string, fileId: string) =>
  hmacSha256(coreKey('erxes-customer-pictures-v1'), `${orgId}:${fileId}`, 'base64url');

/**
 * A stored picture address as the customer's portal opens it; one outside core stays as it is.
 * Only a picture gets an open address: null for any other file, or one that is gone.
 */
export const portalPicture = async (tx: Db, stored: string | null) => {
  const id = pictureFileId(stored);

  if (!id) return stored;

  const [picture] = await tx
    .select({ id: files.id })
    .from(files)
    .where(and(eq(files.id, id), eq(files.status, 'ready'), like(files.contentType, 'image/%')))
    .limit(1);

  if (!picture) return null;

  const orgId = requestOrgId();

  return appLink(tx, `${PICTURES}${orgId}/${id}/${signatureOf(orgId, id)}`);
};

/** Whether the address is one `portalPicture` gave: a form sending the profile back unchanged. */
export const isPortalPicture = async (tx: Db, address: string) =>
  address.startsWith(await appLink(tx, PICTURES));

const tooLarge = () =>
  fail(
    'FILE_TOO_LARGE',
    `Pictures can be up to ${CUSTOMER_PICTURE_MAX_MB} MB, sent with a Content-Length`,
    { maxSizeMb: CUSTOMER_PICTURE_MAX_MB },
  );

/** Stores a customer's picture and returns its stored address. Call it outside any scope. */
export const storePicture = async (file: File) => {
  const orgId = requestOrgId();
  const input = { name: file.name.slice(0, 255) || 'picture', contentType: file.type };

  if (file.size > CUSTOMER_PICTURE_MAX_MB * MB) throw tooLarge();

  if (!EMAIL_IMAGE_TYPES.some((type) => type === file.type)) {
    throw fail('FILE_TYPE_NOT_ALLOWED', 'Pictures are PNG, JPEG, GIF or WebP', {
      allowedTypes: [...EMAIL_IMAGE_TYPES],
    });
  }

  await withOrg(orgId, async (tx) =>
    assertUploadAllowed(await fileSettingsOf(tx), { ...input, size: file.size }),
  );

  const { id } = await storeServerFile(orgId, {
    ...input,
    body: Buffer.from(await file.arrayBuffer()),
    source: PICTURE_SOURCE,
  });

  return `${CORE_API_PREFIX}/files/${id}/download`;
};

/**
 * An uploaded picture is read into memory, so its size must be known, and within the limit,
 * before any of it is read. The form around it gets 64 KB.
 */
export const pictureSize: RequestHandler = (req, _res, next) => {
  const length = Number(req.get('content-length') ?? Number.NaN);

  if (req.method === 'POST' && !(length <= CUSTOMER_PICTURE_MAX_MB * MB + 64 * 1024)) {
    throw tooLarge();
  }

  next();
};

/** `GET /core/v1/files/pictures/<org>/<file>/<signature>`: the signature is the permission. */
export const picturesRouter = Router();

picturesRouter.get('/files/pictures/:orgId/:id/:signature', async (req, res) => {
  const { orgId, id, signature } = req.params;

  if (!safeEqual(signature, signatureOf(orgId, id))) throw notFound('File');

  const url = await withOrg(orgId, async (tx) => downloadUrlOf(tx, await readyFile(tx, id), false));

  // The link behind it is short-lived, so the redirect is asked for each time.
  res.setHeader('Cache-Control', 'private, no-store');
  res.redirect(302, url);
});

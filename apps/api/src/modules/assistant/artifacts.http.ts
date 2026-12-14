import { files, publishedArtifacts, withSystem } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '~/http/errors';
import { readFileBytes } from '~/modules/files/files.service';
import { ARTIFACT_FILE_SOURCE } from './publishedArtifacts.service';

const Slug = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

/**
 * How the page is served, whatever it holds: a sandbox with no script, no plugin and no form,
 * loading nothing but its own styles and pictures, never framed and never indexed. Links may
 * open in a new tab (`allow-popups`), outside the sandbox, so the sites they open work.
 */
const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Disposition': 'inline',
  'Content-Security-Policy':
    "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; script-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  // A minute: an unpublished page leaves shared caches soon after.
  'Cache-Control': 'public, max-age=60, must-revalidate',
};

/** The published report's organisation and file, or nothing: a missing and a taken-down report look the same. */
const findPublished = (slug: string) =>
  withSystem('public artifact lookup', (tx) =>
    tx
      .select({ orgId: publishedArtifacts.orgId, fileId: publishedArtifacts.fileId })
      .from(publishedArtifacts)
      .innerJoin(files, eq(files.id, publishedArtifacts.fileId))
      .where(
        and(
          eq(publishedArtifacts.slug, slug),
          eq(files.status, 'ready'),
          eq(files.contentType, 'text/html'),
          eq(files.source, ARTIFACT_FILE_SOURCE),
        ),
      )
      .limit(1),
  );

/**
 * `GET /core/v1/artifacts/:slug` for anyone, with no sign-in: a report a member published. The
 * bytes are read here and sent with the headers above, never redirected to storage, whose
 * links would not carry them.
 */
export const publicArtifactsRouter = Router();

publicArtifactsRouter.get('/:slug', async (req, res) => {
  const slug = Slug.safeParse(req.params.slug);
  const [found] = slug.success ? await findPublished(slug.data) : [];

  if (!found) throw notFound('Artifact');

  const { body } = await readFileBytes(found.orgId, found.fileId);

  res.set(HEADERS).send(body);
});

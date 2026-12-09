import { organizations } from '@erxes/core-db';
import { and, eq, isNull, sql } from 'drizzle-orm';

/** Organisations erxes.io has not deleted: the only ones a lookup across organisations finds. */
export const notDeleted = isNull(organizations.deletedAt);

/** The organisation at a subdomain, any case; a deleted one there no longer counts. */
export const atSubdomain = (subdomain: string) =>
  and(notDeleted, eq(sql`lower(${organizations.subdomain})`, subdomain.toLowerCase()));

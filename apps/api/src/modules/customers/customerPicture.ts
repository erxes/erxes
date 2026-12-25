import { CORE_API_PREFIX } from '@erxes/core-contract';
import { companies, customers, type Db, files, withRowLimits } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { discardFiles } from '~/modules/files/files.service';

/** The `source` of a picture a customer uploaded: it goes once no contact shows it. */
export const PICTURE_SOURCE = 'customer-picture';

const STORED = new RegExp(`^${CORE_API_PREFIX}/files/([A-Za-z0-9]+)/download$`);

/** The file a stored picture address names; undefined for a picture outside core. */
export const pictureFileId = (address: string | null) => STORED.exec(address ?? '')?.[1];

const shownBy = (table: typeof customers | typeof companies, address: string) => (tx: Db) =>
  tx.select({ id: table.id }).from(table).where(eq(table.avatarUrl, address)).limit(1);

/** Deletes a picture a customer uploaded, once no customer or company shows it. */
export const discardPicture = async (client: Db, address: string | null) => {
  const id = pictureFileId(address);

  if (!id || !address) return;

  const [picture] = await client
    .select({ id: files.id })
    .from(files)
    .where(and(eq(files.id, id), eq(files.source, PICTURE_SOURCE)))
    .limit(1);

  if (!picture) return;

  // Every contact counts, also those an API key with row limits can't see.
  const shown = await withRowLimits({ owners: null, tags: null }, async (tx) => [
    ...(await shownBy(customers, address)(tx)),
    ...(await shownBy(companies, address)(tx)),
  ]);

  if (!shown.length) await discardFiles(client, [id]);
};

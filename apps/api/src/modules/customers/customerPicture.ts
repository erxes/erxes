import { CORE_API_PREFIX } from '@erxes/core-contract';
import { companies, customers, type Db, files } from '@erxes/core-db';
import { and, eq, notExists } from 'drizzle-orm';
import { discardFiles } from '~/modules/files/files.service';

/** The `source` of a picture a customer uploaded: it goes once no contact shows it. */
export const PICTURE_SOURCE = 'customer-picture';

const STORED = new RegExp(`^${CORE_API_PREFIX}/files/([A-Za-z0-9]+)/download$`);

/** The file a stored picture address names; undefined for a picture outside core. */
export const pictureFileId = (address: string | null) => STORED.exec(address ?? '')?.[1];

/** Deletes a picture a customer uploaded, once no customer or company shows it. */
export const discardPicture = async (tx: Db, address: string | null) => {
  const id = pictureFileId(address);

  if (!id || !address) return;

  const unused = await tx
    .select({ id: files.id })
    .from(files)
    .where(
      and(
        eq(files.id, id),
        eq(files.source, PICTURE_SOURCE),
        notExists(
          tx.select({ id: customers.id }).from(customers).where(eq(customers.avatarUrl, address)),
        ),
        notExists(
          tx.select({ id: companies.id }).from(companies).where(eq(companies.avatarUrl, address)),
        ),
      ),
    );

  await discardFiles(
    tx,
    unused.map((row) => row.id),
  );
};

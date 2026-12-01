import { caller, type Db, files } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { callerCan } from '~/http/access';
import { fail } from '~/http/errors';
import { lockRows } from '~/lib/locks';
import { oneRow } from '~/lib/rows';
import { recordAudit } from '~/modules/audit/audit.service';
import { fileWithUrl } from './fileColumns';
import { assertPublicType } from './fileSettings';
import { isUploader, readyFile } from './files.service';

const assertCanPublish = (row: Parameters<typeof isUploader>[0]) => {
  if (caller().type !== 'plugin' && !isUploader(row) && !callerCan('files.moderate')) {
    throw fail(
      'NOT_ALLOWED',
      'Only the uploader or someone who moderates files can make this file public',
    );
  }
};

export const publishFile = async (client: Db, id: string) => {
  await lockRows(client, 'core_files', [id]);

  const row = await readyFile(client, id);

  assertCanPublish(row);
  assertPublicType(row.contentType);

  if (row.public) return row;

  const published = oneRow(
    await client
      .update(files)
      .set({ public: true, updatedAt: sql`now()` })
      .where(eq(files.id, id))
      .returning(fileWithUrl),
  );

  await recordAudit(client, {
    action: 'file.published',
    targetType: 'file',
    targetId: id,
    targetLabel: row.name,
  });

  return published;
};

import { notes, noteVersions, type Transaction } from '@erxes/core-db';
import { like, sql } from 'drizzle-orm';
import { noteText } from '~/lib/editorText';

const blockBodies = <T extends { body: string }>(rows: T[]) =>
  rows.flatMap((row) => {
    const text = noteText(row.body);

    return text.body === row.body ? [] : [{ ...row, ...text }];
  });

export const noteBlockText = async (tx: Transaction) => {
  const changed = blockBodies(
    await tx.select({ id: notes.id, body: notes.body }).from(notes).where(like(notes.body, '[%')),
  );

  if (changed.length) {
    await tx.execute(sql`
      UPDATE ${notes} n
      SET body = v.body,
          mentions = ARRAY(SELECT DISTINCT unnest(n.mentions || v.mentions))
      FROM jsonb_to_recordset(${JSON.stringify(changed)}::jsonb) AS v(id text, body text, mentions text[])
      WHERE n.id = v.id
    `);
  }

  const versions = blockBodies(
    await tx
      .select({ id: noteVersions.id, body: noteVersions.body })
      .from(noteVersions)
      .where(like(noteVersions.body, '[%')),
  );

  if (versions.length) {
    await tx.execute(sql`
      UPDATE ${noteVersions} n
      SET body = v.body
      FROM jsonb_to_recordset(${JSON.stringify(versions)}::jsonb) AS v(id text, body text)
      WHERE n.id = v.id
    `);
  }
};

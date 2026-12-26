import { getPool } from '@erxes/core-db';
import { sql } from 'drizzle-orm';
import { expect, it, vi } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';

useTestDatabase();

it('a connection that drops in a transaction fails its query, and the pool opens another', async () => {
  const client = await getPool().connect();

  try {
    const { rows } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');

    await client.query('BEGIN');

    await adminDb().execute(sql`SELECT pg_terminate_backend(${rows[0]?.pid})`);
    await vi.waitFor(() => expect(client.query('SELECT 1')).rejects.toThrow('not queryable'));
  } finally {
    client.release();
  }

  await expect(getPool().query('SELECT 1 AS ok')).resolves.toMatchObject({ rows: [{ ok: 1 }] });
});

import { describe, expect, it } from 'vite-plus/test';
import { storeServerFile } from '~/modules/files/files.service';
import { useTestDatabase } from './db';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('imports that keep the created time', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  /** Runs a CSV through an import with the given options; the import when done. */
  const run = async (
    recordType: 'customer' | 'company',
    csv: string,
    options: { mode: 'create' | 'update'; matchBy: 'id' | 'email' },
  ) => {
    const file = await storeServerFile(t.ids.org, {
      name: 'old-system.csv',
      contentType: 'text/csv',
      body: Buffer.from(csv),
    });

    const { id } = await t.owner().transfer.createImport({ recordType, fileId: file.id });

    await settle();
    await t.owner().transfer.updateImport({ id, options });
    await t.owner().transfer.startImport({ id });
    await settle();

    return t.owner().transfer.import({ id });
  };

  const timeline = async (targetType: 'customer' | 'company', targetId: string) =>
    (await t.owner().activities.list({ targetType, targetId })).data;

  it('creates records at the time the file gives, and refuses times it can’t trust', async () => {
    const kept: Record<string, [cell: string, createdAt: string]> = {
      zulu: ['2026-06-22T05:05:56.866Z', '2026-06-22T05:05:56.866Z'],
      offset: ['2024-03-05T10:00:00+08:00', '2024-03-05T02:00:00.000Z'],
      spaced: ['2024-03-05 10:00', '2024-03-05T10:00:00.000Z'],
      day: ['2019-01-05', '2019-01-05T00:00:00.000Z'],
      dotted: ['05.03.2024', '2024-03-05T00:00:00.000Z'],
    };

    const refused: Record<string, [cell: string, reason: string]> = {
      tail: ['2024-03-05x', 'not a date'],
      timeTail: ['2024-03-05T10:00:00Zz', 'not a date'],
      word: ['yesterday', 'not a date'],
      feb30: ['2024-02-30', 'not a date'],
      apr31: ['31.04.2024', 'not a date'],
      year50: ['0050-01-01', 'not a date'],
      later: ['2999-01-01', 'in the future'],
    };

    const rows = Object.entries({ ...kept, ...refused }).map(
      ([name, [cell]]) => `${name},${name}@x.mn,${cell}`,
    );

    const done = await run('customer', ['Name,Email,Created', ...rows].join('\n'), {
      mode: 'create',
      matchBy: 'email',
    });

    expect(done.mapping).toMatchObject({ 2: 'createdAt' });
    expect(done.counts).toMatchObject({ create: 5, error: 7 });

    const errors = (await t.owner().transfer.importRows({ id: done.id, action: 'error' })).data;

    expect(Object.fromEntries(errors.map((row) => [row.cells[0], row.error]))).toEqual(
      Object.fromEntries(
        Object.entries(refused).map(([name, [, reason]]) => [
          name,
          expect.stringContaining(reason),
        ]),
      ),
    );

    for (const [name, [, at]] of Object.entries(kept)) {
      const [customer] = (await t.owner().customers.list({ search: `${name}@x.mn` })).data;

      expect({
        name,
        createdAt: customer?.createdAt,
        lastActivityAt: customer?.lastActivityAt,
      }).toEqual({ name, createdAt: at, lastActivityAt: at });

      if (!customer) continue;

      expect(await timeline('customer', customer.id)).toEqual([
        expect.objectContaining({ type: 'customer.created', occurredAt: at }),
      ]);
      expect(
        (await t.owner().audit.list({ action: 'customer.updated', targetId: customer.id })).data,
      ).toEqual([]);
    }
  });

  it.each(['customer', 'company'] as const)(
    'moves an existing %s’s created time, matched by id, with no "updated" entry',
    async (type) => {
      const old =
        type === 'customer'
          ? await t.owner().customers.create({ firstName: 'Old', primaryEmail: 'old@x.mn' })
          : await t.owner().companies.create({ primaryName: 'Old LLC' });

      const done = await run(type, `ID,Created\n${old.id},2020-02-03T04:05:06Z\n`, {
        mode: 'update',
        matchBy: 'id',
      });

      expect(done.counts).toMatchObject({ update: 1, error: 0 });

      const now =
        type === 'customer'
          ? await t.owner().customers.get({ id: old.id })
          : await t.owner().companies.get({ id: old.id });

      expect(now).toMatchObject({
        createdAt: '2020-02-03T04:05:06.000Z',
        lastActivityAt: '2020-02-03T04:05:06.000Z',
      });
      expect(Date.parse(now.updatedAt)).toBeGreaterThan(Date.parse(old.updatedAt));

      const entries = await timeline(type, old.id);

      expect(entries.map((entry) => entry.type)).toEqual([`${type}.created`]);
      expect(entries[0]?.occurredAt).toBe('2020-02-03T04:05:06.000Z');
      expect(
        (await t.owner().audit.list({ action: `${type}.updated`, targetId: old.id })).data,
      ).toEqual([
        expect.objectContaining({
          changes: { createdAt: [old.createdAt, '2020-02-03T04:05:06.000Z'] },
        }),
      ]);
    },
  );
});

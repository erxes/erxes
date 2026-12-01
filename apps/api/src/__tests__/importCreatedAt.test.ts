import { describe, expect, it } from 'vite-plus/test';
import { storeServerFile } from '~/modules/files/files.service';
import { parseTime } from '~/modules/transfer/columns';
import { useTestDatabase } from './db';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const iso = (value: string) => parseTime(value).toISOString();

describe('created times read from a file', () => {
  it('reads dates and ISO times, never one in the future', () => {
    expect(iso('2026-06-22T05:05:56.866Z')).toBe('2026-06-22T05:05:56.866Z');
    expect(iso('2024-03-05T10:00:00+08:00')).toBe('2024-03-05T02:00:00.000Z');
    expect(iso('2024-03-05 10:00')).toBe('2024-03-05T10:00:00.000Z');
    expect(iso('2024-03-05')).toBe('2024-03-05T00:00:00.000Z');
    expect(iso('05.03.2024')).toBe('2024-03-05T00:00:00.000Z');
    expect(() => parseTime('2024-02-30T10:00:00Z')).toThrow('not a date');
    expect(() => parseTime('2024-03-05T25:00:00Z')).toThrow('not a date');
    expect(() => parseTime('yesterday')).toThrow('not a date');
    expect(() => parseTime('2999-01-01')).toThrow('in the future');
  });
});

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

  it('creates records at the time the file gives, timeline included', async () => {
    const done = await run(
      'customer',
      [
        'Name,Email,Created',
        'Ganaa,ganaa@x.mn,2026-06-22T05:05:56.866Z',
        'Tuya,tuya@x.mn,2019-01-05',
        'Later,later@x.mn,2999-01-01',
      ].join('\n'),
      { mode: 'create', matchBy: 'email' },
    );

    expect(done.mapping).toMatchObject({ 2: 'createdAt' });
    expect(done.counts).toMatchObject({ create: 2, error: 1 });
    expect(
      (await t.owner().transfer.importRows({ id: done.id, action: 'error' })).data[0]?.error,
    ).toContain('in the future');

    const [ganaa] = (await t.owner().customers.list({ search: 'ganaa@x.mn' })).data;
    const [tuya] = (await t.owner().customers.list({ search: 'tuya@x.mn' })).data;

    if (!ganaa || !tuya) throw new Error('the customers were not imported');

    expect(ganaa.createdAt).toBe('2026-06-22T05:05:56.866Z');
    expect(tuya.createdAt).toBe('2019-01-05T00:00:00.000Z');
    expect(await timeline('customer', ganaa.id)).toContainEqual(
      expect.objectContaining({ type: 'customer.created', occurredAt: ganaa.createdAt }),
    );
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

      expect(now.createdAt).toBe('2020-02-03T04:05:06.000Z');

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

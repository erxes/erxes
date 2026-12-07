import type { ConditionRule } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

// Days in the organisation's time zone, UTC unless set.
const today = () => new Date().toISOString().slice(0, 10);

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

const rule = (path: string, op: ConditionRule['op'], value: string): ConditionRule => ({
  path: `subject.${path}`,
  op,
  value,
});

const where = (...rules: ConditionRule[]) => JSON.stringify({ match: 'all', rules });

describe('eBarimt receipts, searched', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { settings } = usePosApi();

  it('by config, buyer, bill, day and the plugin’s record, and counted by day', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());

    const branch = await t.owner().ebarimt.createConfig({
      ...settings(),
      name: 'Branch',
      merchantTin: '12345678901',
    });

    const sell = async (
      record: { referenceType: string; referenceId: string; referenceNumber?: string },
      amount: number,
      extra: { ebarimtId?: string; taxBuyer?: { companyNo?: string; consumerNo?: string } },
    ) => {
      const invoice = await t.hr().payments.createInvoice({
        ...record,
        ...extra,
        amount,
        currency: 'MNT',
        description: record.referenceId,
      });

      await t.owner().payments.payTestInvoice({ id: invoice.id });
      await settle();
    };

    // Two orders at the shop, one a person's; a deal's bill to a company at the branch.
    await sell({ referenceType: 'order', referenceId: 'o1', referenceNumber: '#0001' }, 11_000, {
      taxBuyer: { consumerNo: '12345678' },
    });
    await sell({ referenceType: 'deal', referenceId: 'd1', referenceNumber: '#0002' }, 22_000, {
      ebarimtId: branch.id,
      taxBuyer: { companyNo: '1234567' },
    });
    await sell({ referenceType: 'order', referenceId: 'o2' }, 33_000, {});

    const found = async (filters: { filter?: string; search?: string }) =>
      (await t.owner().ebarimt.receipts(filters)).data.map((receipt) => receipt.referenceId);

    // The list filter, on the fields the list offers.
    const paths = (await t.owner().views.fields({ recordType: 'ebarimt_receipt' })).data.map(
      (field) => field.path,
    );

    expect(paths).toEqual(
      expect.arrayContaining(['subject.settingsId', 'subject.buyerType', 'subject.createdAt']),
    );
    expect(await t.owner().ebarimt.receipts({})).toMatchObject({ totalCount: 3 });
    expect(await found({ filter: where(rule('settingsId', 'eq', 'Branch')) })).toEqual(['d1']);
    expect(await found({ filter: where(rule('buyerType', 'eq', 'B2B_RECEIPT')) })).toEqual(['d1']);
    expect(await found({ filter: where(rule('customerName', 'contains', 'acme')) })).toEqual([
      'd1',
    ]);
    expect(await found({ filter: where(rule('referenceNumber', 'eq', '#0001')) })).toEqual(['o1']);
    expect(await found({ filter: where(rule('referenceType', 'eq', 'order')) })).toEqual([
      'o2',
      'o1',
    ]);
    expect(await found({ filter: where(rule('createdAt', 'eq', today())) })).toHaveLength(3);
    expect(await found({ filter: where(rule('createdAt', 'gte', tomorrow())) })).toEqual([]);
    await expect(found({ filter: where(rule('nothing', 'eq', 'x')) })).rejects.toMatchObject({
      code: 'INVALID_FILTER',
    });

    // The search: a bill, a buyer, the plugin's number; never a lottery number.
    expect(await found({ search: 'BILL2' })).toEqual(['d1']);
    expect(await found({ search: 'LT3' })).toEqual([]);
    expect(paths).not.toContain('subject.lottery');
    expect(await found({ search: '12345678901' })).toEqual(['d1']);
    expect(await found({ search: '12345678' })).toEqual(['o1']);
    expect(await found({ search: '#0001' })).toEqual(['o1']);
    expect(await found({ search: 'acme' })).toEqual(['d1']);

    const [first] = (await t.owner().ebarimt.receipts({ referenceId: 'o1' })).data;

    expect(first).toMatchObject({ referenceNumber: '#0001', referenceType: 'order' });

    // A day's count and what its issued receipts came to.
    expect(await t.owner().ebarimt.receiptDays({ days: [today(), tomorrow()] })).toEqual({
      data: [expect.objectContaining({ day: today(), count: 3, totalAmount: 66_000 })],
    });
    expect(
      (
        await t.owner().ebarimt.receiptDays({
          days: [today()],
          filter: where(rule('settingsId', 'eq', 'Branch')),
        })
      ).data,
    ).toMatchObject([{ count: 1, totalAmount: 22_000 }]);

    expect((await t.other().ebarimt.receipts({})).data).toEqual([]);
  });

  it('are seen with ebarimt.view, which sends none', async () => {
    await expect(t.member().ebarimt.receipts({})).rejects.toMatchObject({ status: 403 });
    await expect(t.member().ebarimt.receiptDays({ days: [today()] })).rejects.toMatchObject({
      status: 403,
    });

    const role = await t.owner().roles.create({ name: 'Tax clerk', permissions: ['ebarimt.view'] });

    await t.owner().users.update({ id: t.ids.member, role: role.key });

    expect((await t.member().ebarimt.receipts({})).totalCount).toBe(3);
    expect(
      (await t.member().views.fields({ recordType: 'ebarimt_receipt' })).data.length,
    ).toBeGreaterThan(0);

    const [receipt] = (await t.member().ebarimt.receipts({})).data;

    await expect(
      t.member().ebarimt.sync({ invoiceId: receipt?.invoiceId ?? '' }),
    ).rejects.toMatchObject({ status: 403 });
  });
});

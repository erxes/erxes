import type { InvoiceLineInput } from '@erxes/core-contract';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

/** What a plugin tells eBarimt: how its lines are taxed, and that it sends its own receipts. */
describe('ebarimt and plugins', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  beforeAll(async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());
  });

  const order = (referenceId: string, lines?: InvoiceLineInput[]) =>
    t.hr().payments.createInvoice({
      amount: 30_000,
      currency: 'MNT',
      description: 'Tour',
      referenceType: 'order',
      referenceId,
      lines,
    });

  it('taxes a line without a core product as the plugin says', async () => {
    const invoice = await order('o9', [
      {
        name: 'Museum ticket',
        quantity: 1,
        unitPrice: 10_000,
        barcode: '4006381333931',
        tax: { category: 'exempt', code: '501' },
      },
      { name: 'Guide', quantity: 1, unitPrice: 20_000 },
    ]);

    expect(invoice.lines[0]).toMatchObject({
      barcode: '4006381333931',
      tax: { category: 'exempt', code: '501' },
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();
    expect(fake.puts).toMatchObject([
      {
        totalAmount: 300,
        receipts: [
          {
            taxType: 'VAT_FREE',
            totalVAT: 0,
            items: [
              {
                name: 'Museum ticket',
                barCode: '4006381333931',
                barCodeType: 'GS1',
                taxProductCode: '501',
              },
            ],
          },
          { taxType: 'VAT_ABLE', totalAmount: 200, items: [{ name: 'Guide', barCode: '' }] },
        ],
      },
    ]);
  });

  it('issues receipts for payments taken outside a gateway, coded by how they were paid', async () => {
    const recorded = (method: 'cash' | 'card', referenceId: string) =>
      t.hr().payments.recordPayment({
        method,
        amount: 30_000,
        currency: 'MNT',
        description: 'Tour',
        referenceType: 'order',
        referenceId,
      });

    await recorded('cash', 'cash1');
    await settle();
    expect(fake.puts.at(-1)).toMatchObject({ payments: [{ code: 'CASH', paidAmount: 300 }] });

    const card = await recorded('card', 'card1');

    await settle();
    expect(fake.puts.at(-1)).toMatchObject({
      payments: [{ code: 'PAYMENT_CARD', paidAmount: 300 }],
    });
    expect((await t.owner().ebarimt.receipts({ invoiceId: card.id })).data).toMatchObject([
      { kind: 'put', status: 'success' },
    ]);
  });

  it('lists each method of a split on one receipt, and cuts them with a refund', async () => {
    const puts = fake.puts.length;

    const invoice = await t.hr().payments.recordPayment({
      method: 'cash',
      amount: 20_000,
      currency: 'MNT',
      description: 'Stay',
      referenceType: 'order',
      referenceId: 'split1',
      split: [
        { method: 'cash', amount: 12_000 },
        { method: 'card', amount: 8_000 },
      ],
    });

    await settle();
    expect(fake.puts).toHaveLength(puts + 1);
    expect(fake.puts.at(-1)).toMatchObject({
      totalAmount: 200,
      payments: [
        { code: 'CASH', paidAmount: 120 },
        { code: 'PAYMENT_CARD', paidAmount: 80 },
      ],
    });

    await t
      .owner()
      .payments.refund({ id: invoice.id, amount: 5_000, reason: 'Late', manual: true });
    await settle();
    expect(fake.puts).toHaveLength(puts + 2);
    expect(fake.puts.at(-1)).toMatchObject({
      totalAmount: 150,
      payments: [
        { code: 'CASH', paidAmount: 90 },
        { code: 'PAYMENT_CARD', paidAmount: 60 },
      ],
    });
  });

  it('cuts a split the same after a refund whatever order its shares came in', async () => {
    const shares = [
      { method: 'cash' as const, amount: 4_901 },
      { method: 'card' as const, amount: 4_899 },
      { method: 'transfer' as const, amount: 201 },
    ];

    const cutCash = async (referenceId: string, split: typeof shares) => {
      const invoice = await t.hr().payments.recordPayment({
        method: 'cash',
        amount: 10_001,
        currency: 'MNT',
        description: 'Stay',
        referenceType: 'order',
        referenceId,
        split,
      });

      await t
        .owner()
        .payments.refund({ id: invoice.id, amount: 5_000, reason: 'Late', manual: true });
      await settle();

      return fake.puts.at(-1)?.payments;
    };

    const forward = await cutCash('order1', shares);

    expect(forward).toMatchObject([{ code: 'CASH', paidAmount: 24.51 }, {}, {}]);
    expect(await cutCash('order2', shares.toReversed())).toEqual(forward);
  });

  it('keeps a split adding up to the receipt when a line is left off it', async () => {
    await t.hr().payments.recordPayment({
      method: 'cash',
      amount: 30_000,
      currency: 'MNT',
      description: 'Stay and deposit',
      referenceType: 'order',
      referenceId: 'split2',
      lines: [
        { name: 'Room', quantity: 1, unitPrice: 20_000 },
        { name: 'Deposit', quantity: 1, unitPrice: 10_000, tax: { category: 'outside' } },
      ],
      split: [
        { method: 'cash', amount: 18_000 },
        { method: 'card', amount: 12_000 },
      ],
    });

    await settle();

    const put = fake.puts.at(-1);

    expect(put).toMatchObject({
      totalAmount: 200,
      payments: [
        { code: 'CASH', paidAmount: 120 },
        { code: 'PAYMENT_CARD', paidAmount: 80 },
      ],
    });
  });

  it('issues receipts for every plugin’s invoices and core’s own, with no plugin picked', async () => {
    const ours = await t.owner().payments.createInvoice({
      amount: 30_000,
      currency: 'MNT',
      description: 'Walk-in',
      referenceType: 'order',
      referenceId: 'core1',
    });

    const theirs = await order('hr1');

    await t.owner().payments.payTestInvoice({ id: ours.id });
    await t.owner().payments.payTestInvoice({ id: theirs.id });
    await settle();

    for (const invoice of [ours, theirs]) {
      expect((await t.owner().ebarimt.receipts({ invoiceId: invoice.id })).data).toMatchObject([
        { kind: 'put', status: 'success', source: invoice.source },
      ]);
    }
  });

  it('never issues receipts for a plugin that sends its own', async () => {
    const invoice = await order('own');

    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '2',
      scopes: ['payments:read', 'payments:write'],
      taxReceipts: 'own',
    });

    expect(await saveEbarimt(t.owner(), settings())).toMatchObject({ status: 'active' });
    expect((await t.owner().ebarimt.printTemplates({})).data.map((row) => row.plugin)).toEqual([
      'core',
    ]);

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();
    expect((await t.owner().ebarimt.receipts({ invoiceId: invoice.id })).data).toEqual([]);

    // Core sends none for it, so a config that is off is no reason to refuse.
    const closed = await t
      .owner()
      .ebarimt.createConfig({ ...settings(), name: 'Closed', status: 'disabled' });

    expect(
      await t.hr().payments.createInvoice({
        amount: 30_000,
        currency: 'MNT',
        description: 'Tour',
        referenceType: 'order',
        referenceId: 'own-closed',
        ebarimtId: closed.id,
      }),
    ).toMatchObject({ ebarimtId: closed.id });
  });
});

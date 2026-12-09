import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

/** A ₮1,100 sale in tögrög (110,000 in the smallest unit), ₮220 of it paid with points. */
const sale = (id: string, method: 'cash' | 'card') => ({
  amount: 110_000,
  currency: 'MNT',
  description: `Order #${id}`,
  referenceType: 'order',
  referenceId: id,
  method,
  pointsAmount: 22_000,
});

/**
 * Receipts for sales loyalty points paid part of: eBarimt reads the invoice's `pointsAmount`,
 * less what refunds gave back as points, and lists it as its config's `pointsAs` says.
 */
describe('ebarimt receipts for sales paid partly with points', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  beforeAll(async () => {
    await saveEbarimt(t.owner(), settings());
  });

  const lastPut = () => fake.puts.at(-1);

  const refund = (id: string, input: { amount: number; pointsAmount?: number }) =>
    t.hr().payments.refund({ id, manual: true, reason: 'Returned', ...input });

  it('lists points as a non-cash payment, with tax on the whole sale, restated on refunds', async () => {
    const paid = await t.hr().payments.recordPayment(sale('p1', 'cash'));

    await settle();
    expect(lastPut()).toMatchObject({
      totalAmount: 1100,
      totalVAT: 100,
      receipts: [{ items: [{ totalAmount: 1100, totalBonus: 0 }] }],
      payments: [
        { code: 'CASH', paidAmount: 880 },
        { code: 'PAYMENT_CARD', paidAmount: 220 },
      ],
    });

    // Half the points back: the receipt is restated for what is left, in place of the first.
    await refund(paid.id, { amount: 0, pointsAmount: 11_000 });
    await settle();
    expect(lastPut()).toMatchObject({
      totalAmount: 990,
      inactiveId: 'BILL1',
      payments: [
        { code: 'CASH', paidAmount: 880 },
        { code: 'PAYMENT_CARD', paidAmount: 110 },
      ],
    });

    // Money and the rest of the points together.
    await refund(paid.id, { amount: 44_000, pointsAmount: 11_000 });
    await settle();
    expect(lastPut()).toMatchObject({
      totalAmount: 440,
      inactiveId: 'BILL2',
      payments: [{ code: 'CASH', paidAmount: 440 }],
    });

    // Points paying all of a sale: a non-cash payment for all of it.
    await t.hr().payments.recordPayment({
      ...sale('p2', 'cash'),
      amount: 22_000,
      method: 'points',
    });
    await settle();
    expect(lastPut()).toMatchObject({
      totalAmount: 220,
      payments: [{ code: 'PAYMENT_CARD', paidAmount: 220 }],
    });
  });

  it('lists only the money of a sale paid at the gateway after its invoice was cancelled', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });

    const { method: _method, ...invoice } = sale('g1', 'card');
    const opened = await t.hr().payments.createInvoice(invoice);

    // The plugin gave the ₮220 of points back when the invoice was cancelled; the payer paid
    // the ₮880 at the gateway after all.
    await t.hr().payments.cancelInvoice({ id: opened.id });
    await t.owner().payments.payTestInvoice({ id: opened.id });
    await settle();
    expect(lastPut()).toMatchObject({
      totalAmount: 880,
      payments: [{ code: 'PAYMENT_CARD', paidAmount: 880 }],
    });
  });

  it('takes points off the lines before tax when the config says discount', async () => {
    await saveEbarimt(t.owner(), { ...settings(), pointsAs: 'discount' });

    const paid = await t.hr().payments.recordPayment(sale('d1', 'card'));

    await settle();
    expect(lastPut()).toMatchObject({
      totalAmount: 880,
      totalVAT: 80,
      receipts: [{ items: [{ qty: 1, unitPrice: 1100, totalBonus: 220, totalAmount: 880 }] }],
      payments: [{ code: 'PAYMENT_CARD', paidAmount: 880 }],
    });

    const puts = fake.puts.length;

    // Points back alone leave the money paid, and the receipt, as they were.
    await refund(paid.id, { amount: 0, pointsAmount: 11_000 });
    await settle();
    expect(fake.puts).toHaveLength(puts);

    // Money back: restated, the points still paying their share off the lines.
    await refund(paid.id, { amount: 44_000 });
    await settle();
    expect(lastPut()).toMatchObject({
      totalAmount: 440,
      totalVAT: 40,
      receipts: [{ items: [{ unitPrice: 550, totalBonus: 110, totalAmount: 440 }] }],
      payments: [{ code: 'PAYMENT_CARD', paidAmount: 440 }],
    });

    // Points paying all of a sale leave nothing to tax: no receipt.
    const before = fake.puts.length;

    const all = await t.hr().payments.recordPayment({
      ...sale('d2', 'card'),
      amount: 22_000,
      method: 'points',
    });

    await settle();
    expect(fake.puts).toHaveLength(before);
    expect((await t.owner().ebarimt.receipts({ invoiceId: all.id })).data).toEqual([]);
  });
});

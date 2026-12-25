import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('the receipt of an invoice whose goods came back', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  const paidInvoice = async () => {
    const invoice = await t.hr().payments.recordPayment({
      amount: 100_000,
      currency: 'MNT',
      description: 'Order #8',
      referenceType: 'order',
      referenceId: 'o8',
      method: 'cash',
      lines: [
        { name: 'Boots', quantity: 2, unitPrice: 40_000 },
        { name: 'Hat', quantity: 1, unitPrice: 20_000 },
      ],
    });

    await settle();

    return invoice;
  };

  it('lists what a refund says the customer keeps', async () => {
    await saveEbarimt(t.owner(), settings());

    const { id } = await paidInvoice();

    await t.hr().payments.refund({
      id,
      amount: 60_000,
      reason: 'A pair of boots and the hat back',
      manual: true,
      lines: [{ name: 'Boots', quantity: 1, unitPrice: 40_000 }],
    });
    await settle();
    expect(fake.puts.at(-1)).toMatchObject({
      receipts: [{ items: [{ name: 'Boots', qty: 1, totalAmount: 400 }] }],
    });

    // Money given back later without lines: the same goods, for less.
    await t.hr().payments.refund({ id, amount: 10_000, reason: 'A scratch', manual: true });
    await settle();
    expect(fake.puts.at(-1)).toMatchObject({
      receipts: [{ items: [{ name: 'Boots', qty: 1, totalAmount: 300 }] }],
    });
  });

  it('refuses lines that do not add up to what is left, and gives nothing back', async () => {
    const { id } = await paidInvoice();

    await expect(
      t.hr().payments.refund({
        id,
        amount: 60_000,
        reason: 'Boots back',
        manual: true,
        lines: [{ name: 'Boots', quantity: 1, unitPrice: 50_000 }],
      }),
    ).rejects.toMatchObject({ code: 'LINES_MISMATCH' });
    expect(await t.hr().payments.getInvoice({ id })).toMatchObject({ refundedAmount: 0 });
  });
});

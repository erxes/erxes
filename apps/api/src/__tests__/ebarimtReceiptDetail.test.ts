import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('an eBarimt receipt, in full', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { settings } = usePosApi();

  it('has its lines and payments, its config and the receipt that replaced it', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());

    const phone = await t.owner().products.create({ kind: 'goods', name: 'Phone', code: 'P1' });

    const invoice = await t.hr().payments.createInvoice({
      amount: 130_000,
      currency: 'MNT',
      description: 'Order #7',
      referenceType: 'order',
      referenceId: 'o7',
      lines: [
        { productId: phone.id, quantity: 2, unitPrice: 55_000 },
        { name: 'Book', quantity: 1, unitPrice: 20_000 },
      ],
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();
    await t.hr().payments.refund({ id: invoice.id, amount: 20_000, reason: 'The book back' });
    await settle();

    const [replacement, issued] = (await t.owner().ebarimt.receipts({ invoiceId: invoice.id }))
      .data;

    // Amounts in möngö, as the receipt keeps them; PosAPI got them in tögrög.
    const detail = await t.hr().ebarimt.receipt({ id: issued?.id ?? '' });

    expect(detail).toMatchObject({
      id: issued?.id,
      billId: 'BILL1',
      configName: 'Main shop',
      lines: [
        { name: 'P1 - Phone', qty: 2, unitPrice: 55_000, totalAmount: 110_000, totalVat: 10_000 },
        { name: 'Book', qty: 1, unitPrice: 20_000, totalAmount: 20_000 },
      ],
      payments: [{ code: 'PAYMENT_CARD', paidAmount: 130_000 }],
      linked: [{ id: replacement?.id, previousId: issued?.id }],
    });
    // The lottery number prints, never lists; what was sent shows only as lines and payments.
    expect(detail).not.toHaveProperty('lottery');
    expect(detail).not.toHaveProperty('request');
    expect(detail).not.toHaveProperty('response');

    expect((await t.owner().ebarimt.receipt({ id: replacement?.id ?? '' })).linked).toEqual([
      expect.objectContaining({ id: issued?.id }),
    ]);

    // Another organisation finds nothing.
    await expect(t.other().ebarimt.receipt({ id: issued?.id ?? '' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

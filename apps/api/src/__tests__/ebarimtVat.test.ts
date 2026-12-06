import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('eBarimt VAT', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  it('sends each line and sub-receipt its own VAT to four decimals, as PosAPI checks them', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());

    const filter = await t.owner().products.create({ kind: 'goods', name: 'Air filter' });

    // Goods and their delivery: each line's VAT rounded on its own would add up to 2,727.28.
    const invoice = await t.hr().payments.createInvoice({
      amount: 3_000_000,
      currency: 'MNT',
      description: 'Order #8',
      referenceType: 'order',
      referenceId: 'o8',
      lines: [
        { productId: filter.id, quantity: 1, unitPrice: 2_500_000 },
        { name: 'Хүргэлт', quantity: 1, unitPrice: 500_000 },
      ],
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    // PosAPI checks each line against its own share (454.55 for the 5,000) and the sub-receipt
    // against the 30,000's (2,727.27), so the taxes go to four decimals and add up.
    expect(fake.puts.at(-1)).toMatchObject({
      totalAmount: 30_000,
      totalVAT: 2727.2727,
      receipts: [
        {
          totalAmount: 30_000,
          totalVAT: 2727.2727,
          items: [{ totalVAT: 2272.7273 }, { totalVAT: 454.5455 }],
        },
      ],
    });
    expect((await t.owner().ebarimt.receipts({ invoiceId: invoice.id })).data[0]).toMatchObject({
      status: 'success',
      totalVat: 272_727,
    });
  });
});

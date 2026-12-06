import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('ebarimt item names', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  it('prints a product’s short name, after its code, in place of the line’s name', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());

    const products = t.owner().products;
    const shirt = await products.create({ kind: 'goods', name: 'Shirt, cotton, size M' });
    const tea = await products.create({ kind: 'goods', name: 'Green tea 100 g', code: 'T1' });

    await products.update({ id: shirt.id, shortName: 'Shirt' });
    await products.update({ id: tea.id, shortName: 'Tea' });

    const plain = await products.create({ kind: 'goods', name: 'Cup' });

    const invoice = await t.hr().payments.createInvoice({
      amount: 3_000,
      currency: 'MNT',
      description: 'Order #9',
      referenceType: 'order',
      referenceId: 'o9',
      lines: [
        { productId: shirt.id, quantity: 1, unitPrice: 1_000 },
        { productId: tea.id, quantity: 1, unitPrice: 1_000 },
        { productId: plain.id, quantity: 1, unitPrice: 1_000 },
      ],
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    expect(fake.puts.at(-1)).toMatchObject({
      receipts: [{ items: [{ name: 'Shirt' }, { name: 'T1 - Tea' }, { name: 'Cup' }] }],
    });
  });
});

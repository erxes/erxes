import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('eBarimt product rules on variants', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  it('tax a variant by its own rule, else its product’s, else its category’s', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());

    const kids = await t.owner().productCategories.create({ name: 'Kids' });
    const jacket = { kind: 'goods' as const, name: 'Jacket', categoryId: kids.id };
    const parent = await t.owner().products.create(jacket);

    const variant = (color: string) =>
      t
        .owner()
        .products.create({ ...jacket, parentId: parent.id, variantOptions: { Color: color } });

    const red = await variant('Red');
    const blue = await variant('Blue');

    const hat = await t
      .owner()
      .products.create({ kind: 'goods', name: 'Hat', categoryId: kids.id });

    await t.owner().ebarimt.createProductRule({
      title: 'Kids',
      kind: 'vat',
      categoryIds: [kids.id],
      taxType: 'VAT_FREE',
      taxCode: '301',
    });
    // The jacket keeps VAT, in every colour.
    await t.owner().ebarimt.createProductRule({
      title: 'Jackets',
      kind: 'vat',
      productIds: [parent.id],
      taxType: 'VAT_ABLE',
    });
    // Except the blue one, by a rule of its own.
    await t.owner().ebarimt.createProductRule({
      title: 'Blue jacket',
      kind: 'vat',
      productIds: [blue.id],
      taxType: 'VAT_ZERO',
      taxCode: '501',
    });

    const lines = [red, blue, hat].map((product) => ({ productId: product.id }));

    expect((await t.hr().ebarimt.taxInfo({ lines })).lines).toEqual([
      null,
      { taxType: 'VAT_ZERO', taxCode: '501', ctaxPercent: null },
      { taxType: 'VAT_FREE', taxCode: '301', ctaxPercent: null },
    ]);

    // The receipt follows the same: the red jacket is taxed, not VAT-free as its category.
    const invoice = await t.hr().payments.createInvoice({
      amount: 11_000,
      currency: 'MNT',
      description: 'jacket',
      referenceType: 'order',
      referenceId: 'jacket-1',
      lines: [{ productId: red.id, quantity: 1, unitPrice: 11_000 }],
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    expect(fake.puts.at(-1)).toMatchObject({ totalVAT: 10, receipts: [{ taxType: 'VAT_ABLE' }] });
  });
});

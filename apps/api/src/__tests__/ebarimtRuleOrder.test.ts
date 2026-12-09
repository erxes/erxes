import { taxOfLine } from '@erxes/core-contract';
import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('eBarimt product rules: the closest decides', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  const category = (name: string, parentId?: string) =>
    t.owner().productCategories.create({ name, parentId });

  const goods = (name: string, categoryId?: string) =>
    t.owner().products.create({ kind: 'goods', name, categoryId });

  it('refuse a second rule of a kind on a product or category for one config', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());

    const drinks = await category('Drinks');
    const tea = await goods('Tea', drinks.id);

    const airport = await t.owner().ebarimt.createConfig({
      ...settings(),
      name: 'Airport',
      merchantTin: '12345678901',
    });

    const drinksRule = await t.owner().ebarimt.createProductRule({
      title: 'Drinks',
      kind: 'vat',
      categoryIds: [drinks.id],
      taxType: 'VAT_FREE',
    });

    // Another kind on the same category, or a rule on a product in it, is no overlap.
    await t.owner().ebarimt.createProductRule({
      title: 'Drinks city tax',
      kind: 'ctax',
      categoryIds: [drinks.id],
      taxPercent: 1,
    });

    const teaRule = await t.owner().ebarimt.createProductRule({
      title: 'Tea',
      kind: 'vat',
      productIds: [tea.id],
      taxType: 'VAT_ABLE',
    });

    // A rule for every config shares each config with one for the airport's.
    await expect(
      t.owner().ebarimt.createProductRule({
        title: 'Airport drinks',
        kind: 'vat',
        categoryIds: [drinks.id],
        settingsIds: [airport.id],
        taxType: 'VAT_ZERO',
      }),
    ).rejects.toMatchObject({
      code: 'TAKEN',
      data: { field: 'categoryIds', id: drinksRule.id, values: [drinks.id] },
    });
    await expect(
      t.owner().ebarimt.updateProductRule({
        id: drinksRule.id,
        rule: {
          title: 'Drinks',
          kind: 'vat',
          productIds: [tea.id],
          categoryIds: [drinks.id],
          taxType: 'VAT_FREE',
        },
      }),
    ).rejects.toMatchObject({
      code: 'TAKEN',
      data: { field: 'productIds', id: teaRule.id, values: [tea.id] },
    });

    // A rule changed in place doesn't overlap itself.
    await expect(
      t.owner().ebarimt.updateProductRule({
        id: drinksRule.id,
        rule: { title: 'Soft drinks', kind: 'vat', categoryIds: [drinks.id], taxType: 'VAT_ZERO' },
      }),
    ).resolves.toMatchObject({ title: 'Soft drinks', taxType: 'VAT_ZERO' });
  });

  it('tax a product by its own rule, else its category’s, else the nearest one above', async () => {
    const food = await category('Food');
    const dairy = await category('Dairy', food.id);
    const cheese = await category('Cheese', dairy.id);
    const alcohol = await category('Alcohol');

    const apple = await goods('Apple', food.id);
    const milk = await goods('Milk', dairy.id);
    const brie = await goods('Brie', cheese.id);
    const beer = await goods('Beer', alcohol.id);
    const kvass = await goods('Kvass', alcohol.id);
    const salt = await goods('Salt');

    await t.owner().ebarimt.createProductRule({
      title: 'Food',
      kind: 'vat',
      categoryIds: [food.id],
      taxType: 'VAT_FREE',
      taxCode: '301',
    });
    await t.owner().ebarimt.createProductRule({
      title: 'Cheese',
      kind: 'vat',
      categoryIds: [cheese.id],
      taxType: 'VAT_ZERO',
      taxCode: '501',
    });
    await t.owner().ebarimt.createProductRule({
      title: 'Alcohol',
      kind: 'ctax',
      categoryIds: [alcohol.id],
      taxPercent: 2,
    });
    // A 0 % city tax on one product excepts it from its category's.
    await t.owner().ebarimt.createProductRule({
      title: 'Kvass',
      kind: 'ctax',
      productIds: [kvass.id],
      taxPercent: 0,
    });

    const lines = [apple, milk, brie, beer, kvass, salt].map((product) => ({
      productId: product.id,
    }));

    expect((await t.hr().ebarimt.taxInfo({ lines })).lines).toEqual([
      { taxType: 'VAT_FREE', taxCode: '301', ctaxPercent: null },
      // Dairy has no rule of its own: the nearest one above, Food's.
      { taxType: 'VAT_FREE', taxCode: '301', ctaxPercent: null },
      { taxType: 'VAT_ZERO', taxCode: '501', ctaxPercent: null },
      { taxType: null, taxCode: null, ctaxPercent: 2 },
      null,
      null,
    ]);
  });

  it('pair a group’s products only when they are taxed alike', async () => {
    const coffee = await goods('Coffee');
    const cup = await goods('Cup deposit');

    await t.owner().ebarimt.createProductRule({
      title: 'Deposits',
      kind: 'vat',
      productIds: [cup.id],
      taxType: 'NOT_SEND',
    });
    await t.owner().ebarimt.createProductGroup({ mainProductId: coffee.id, subProductId: cup.id });

    const invoice = await t.hr().payments.createInvoice({
      amount: 2 * 5_500 + 2 * 1_000,
      currency: 'MNT',
      description: 'coffee',
      referenceType: 'order',
      referenceId: 'coffee-1',
      lines: [
        { productId: coffee.id, quantity: 2, unitPrice: 5_500 },
        { productId: cup.id, quantity: 2, unitPrice: 1_000 },
      ],
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    // The deposit stays off the receipt instead of being taxed inside the coffee's line.
    expect(fake.puts.at(-1)).toMatchObject({
      totalAmount: 110,
      receipts: [{ items: [{ name: 'Coffee', qty: 2, totalAmount: 110 }] }],
    });
  });

  it('pair a group across repeated lines of its products', async () => {
    const bun = await goods('Bun');
    const sauce = await goods('Sauce');

    await t.owner().ebarimt.createProductGroup({ mainProductId: bun.id, subProductId: sauce.id });

    const invoice = await t.hr().payments.createInvoice({
      amount: 2 * 2_000 + 2 * 500,
      currency: 'MNT',
      description: 'buns',
      referenceType: 'order',
      referenceId: 'buns-1',
      lines: [
        { productId: bun.id, quantity: 1, unitPrice: 2_000 },
        { productId: bun.id, quantity: 1, unitPrice: 2_000 },
        { productId: sauce.id, quantity: 2, unitPrice: 500 },
      ],
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    // Both buns take a sauce: no sauce is left on a line of its own.
    expect(fake.puts.at(-1)?.receipts).toMatchObject([
      {
        items: [
          { name: 'Bun', qty: 1, totalAmount: 25 },
          { name: 'Bun', qty: 1, totalAmount: 25 },
        ],
      },
    ]);
  });

  it('drop a removed config from its rules, and the rules that were only its', async () => {
    const config = (name: string, merchantTin: string) =>
      t.owner().ebarimt.createConfig({ ...settings(), name, merchantTin });

    const kiosk = await config('Kiosk', '12345678911');
    const cafe = await config('Cafe', '12345678912');
    const [water, juice] = [await goods('Kiosk water'), await goods('Cafe juice')];

    // Named twice, it is kept once.
    const only = await t.owner().ebarimt.createProductRule({
      title: 'Kiosk water',
      kind: 'vat',
      productIds: [water.id],
      settingsIds: [kiosk.id, kiosk.id],
      taxType: 'VAT_ZERO',
    });

    expect(only.settingsIds).toEqual([kiosk.id]);

    const shared = await t.owner().ebarimt.createProductRule({
      title: 'Juice',
      kind: 'vat',
      productIds: [juice.id],
      settingsIds: [kiosk.id, cafe.id],
      taxType: 'VAT_ZERO',
    });

    await t.owner().ebarimt.removeConfig({ id: kiosk.id });

    const { data } = await t.owner().ebarimt.productRules();

    // The kiosk's own rule goes rather than turning into every config's; the shared one stays the cafe's.
    expect(data.find((rule) => rule.id === only.id)).toBeUndefined();
    expect(data.find((rule) => rule.id === shared.id)).toMatchObject({ settingsIds: [cafe.id] });
  });

  it('tax a line as its sale, or as its own exception says', () => {
    const sale = {
      ebarimtId: 'config',
      hasVat: true,
      vatPercent: 10,
      hasCtax: false,
      ctaxPercent: 0,
    };

    expect(taxOfLine(sale, null)).toEqual({
      hasVat: true,
      vatPercent: 10,
      hasCtax: false,
      ctaxPercent: 0,
    });
    expect(taxOfLine(sale, { taxType: null, taxCode: null, ctaxPercent: 2 })).toEqual({
      hasVat: true,
      vatPercent: 10,
      hasCtax: true,
      ctaxPercent: 2,
    });
    expect(taxOfLine(sale, { taxType: 'VAT_FREE', taxCode: '301', ctaxPercent: null })).toEqual({
      hasVat: false,
      vatPercent: 0,
      hasCtax: false,
      ctaxPercent: 0,
    });
    // VAT at 0 % is VAT; a config's city tax covers every line still taxed.
    expect(taxOfLine({ ...sale, vatPercent: 0, hasCtax: true, ctaxPercent: 1 }, null)).toEqual({
      hasVat: true,
      vatPercent: 0,
      hasCtax: true,
      ctaxPercent: 1,
    });
    expect(
      taxOfLine(
        { ...sale, hasVat: false, vatPercent: 0 },
        { taxType: 'NOT_SEND', taxCode: null, ctaxPercent: null },
      ),
    ).toEqual({ hasVat: false, vatPercent: 0, hasCtax: false, ctaxPercent: 0 });
  });
});

import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('eBarimt product rules and groups', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  const goods = (name: string, categoryId?: string) =>
    t.owner().products.create({ kind: 'goods', name, categoryId });

  const pay = async (
    referenceId: string,
    lines: { productId: string; quantity: number; unitPrice: number }[],
    ebarimtId?: string,
  ) => {
    const invoice = await t.hr().payments.createInvoice({
      amount: lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
      currency: 'MNT',
      description: referenceId,
      referenceType: 'order',
      referenceId,
      lines,
      ebarimtId,
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    return fake.puts.at(-1);
  };

  it('are kept by members who manage integrations, each organisation its own', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());

    const drinks = await t.owner().productCategories.create({ name: 'Drinks' });

    await expect(
      t.member().ebarimt.createProductRule({
        title: 'Drinks',
        kind: 'vat',
        categoryIds: [drinks.id],
        taxType: 'VAT_FREE',
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      t.owner().ebarimt.createProductRule({ title: 'Nothing', kind: 'vat', taxType: 'VAT_FREE' }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(
      t.owner().ebarimt.createProductRule({
        title: 'Elsewhere',
        kind: 'ctax',
        categoryIds: [drinks.id],
        taxPercent: 2,
        settingsIds: ['nosuchconfig00000'],
      }),
    ).rejects.toMatchObject({ code: 'INVALID_REFERENCE' });

    const rule = await t.owner().ebarimt.createProductRule({
      title: 'Drinks',
      kind: 'ctax',
      categoryIds: [drinks.id],
      taxPercent: 2,
    });

    expect(rule).toMatchObject({ kind: 'ctax', taxPercent: 2, taxType: null, settingsIds: [] });

    const changed = await t.owner().ebarimt.updateProductRule({
      id: rule.id,
      rule: { title: 'Drinks', kind: 'vat', categoryIds: [drinks.id], taxType: 'VAT_ZERO' },
    });

    expect(changed).toMatchObject({ kind: 'vat', taxType: 'VAT_ZERO', taxPercent: null });
    expect((await t.other().ebarimt.productRules()).data).toEqual([]);

    await t.owner().ebarimt.removeProductRule({ id: rule.id });
    expect((await t.owner().ebarimt.productRules()).data).toEqual([]);
  });

  it('tax products by the closest rule, in its categories and below, with a city tax of their own', async () => {
    const food = await t.owner().productCategories.create({ name: 'Food' });
    const bakery = await t.owner().productCategories.create({ name: 'Bakery', parentId: food.id });
    // A category's rule covers the products in the categories below it.
    const bread = await goods('Bread', bakery.id);
    const cake = await goods('Cake', food.id);
    const beer = await goods('Beer');

    await t.owner().ebarimt.createProductRule({
      title: 'Food',
      kind: 'vat',
      categoryIds: [food.id],
      taxType: 'VAT_FREE',
      taxCode: '301',
    });
    // The cake's own rule is closer than its category's: it keeps VAT.
    await t.owner().ebarimt.createProductRule({
      title: 'Cake',
      kind: 'vat',
      productIds: [cake.id],
      taxType: 'VAT_ABLE',
    });
    await t.owner().ebarimt.createProductRule({
      title: 'Alcohol',
      kind: 'ctax',
      productIds: [beer.id],
      taxPercent: 2,
    });

    expect(
      await pay('r1', [
        { productId: bread.id, quantity: 1, unitPrice: 50_000 },
        { productId: cake.id, quantity: 1, unitPrice: 110_000 },
        { productId: beer.id, quantity: 1, unitPrice: 112_000 },
      ]),
    ).toMatchObject({
      totalVAT: 200,
      totalCityTax: 20,
      receipts: [
        { taxType: 'VAT_FREE', totalAmount: 500, items: [{ taxProductCode: '301' }] },
        {
          taxType: 'VAT_ABLE',
          totalAmount: 2220,
          items: [
            { totalVAT: 100, totalCityTax: 0 },
            { totalVAT: 100, totalCityTax: 20 },
          ],
        },
      ],
    });
  });

  it('apply a rule only on the receipts of the configs it names', async () => {
    const airport = await t.owner().ebarimt.createConfig({
      ...settings(),
      name: 'Airport',
      merchantTin: '12345678901',
    });

    const water = await goods('Water');

    await t.owner().ebarimt.createProductRule({
      title: 'Airport water',
      kind: 'vat',
      productIds: [water.id],
      settingsIds: [airport.id],
      taxType: 'VAT_ZERO',
    });

    const line = { productId: water.id, quantity: 1, unitPrice: 11_000 };

    expect(await pay('c1', [line])).toMatchObject({ receipts: [{ taxType: 'VAT_ABLE' }] });
    expect(await pay('c2', [line], airport.id)).toMatchObject({
      merchantTin: '12345678901',
      receipts: [{ taxType: 'VAT_ZERO' }],
    });
  });

  it('tell a plugin a sale’s taxInfo: its config’s base, and only the lines’ exceptions', async () => {
    const juice = await goods('Juice');
    const vodka = await goods('Vodka');
    const gift = await goods('Gift card');
    const bread = await goods('Plain bread');

    await t.owner().ebarimt.createProductRule({
      title: 'Juice',
      kind: 'vat',
      productIds: [juice.id],
      taxType: 'VAT_FREE',
      taxCode: '305',
    });
    await t.owner().ebarimt.createProductRule({
      title: 'Gift cards',
      kind: 'vat',
      productIds: [gift.id],
      taxType: 'NOT_SEND',
    });
    await t.owner().ebarimt.createProductRule({
      title: 'Spirits',
      kind: 'ctax',
      productIds: [vodka.id],
      taxPercent: 3,
    });

    const lines = [
      { productId: juice.id },
      { productId: vodka.id },
      { productId: gift.id },
      { productId: bread.id },
      { tax: { category: 'exempt' as const, code: '401' } },
    ];

    // With VAT and no city tax: VAT-free and left-off lines, and a city tax of its own.
    expect(await t.hr().ebarimt.taxInfo({ lines })).toMatchObject({
      taxInfo: { hasVat: true, vatPercent: 10, hasCtax: false, ctaxPercent: 0 },
      lines: [
        { taxType: 'VAT_FREE', taxCode: '305', ctaxPercent: null },
        { taxType: null, taxCode: null, ctaxPercent: 3 },
        { taxType: 'NOT_SEND' },
        null,
        { taxType: 'VAT_FREE', taxCode: '401' },
      ],
    });

    // Without VAT and with city tax: no VAT exceptions, no city tax ones, only what is left off.
    const kiosk = await t.owner().ebarimt.createConfig({
      ...settings(),
      name: 'Kiosk',
      merchantTin: '98765432101',
      hasVat: false,
      hasCityTax: true,
      cityTaxPercent: 1,
    });

    expect(await t.hr().ebarimt.taxInfo({ ebarimtId: kiosk.id, lines })).toMatchObject({
      taxInfo: { ebarimtId: kiosk.id, hasVat: false, vatPercent: 0, hasCtax: true, ctaxPercent: 1 },
      lines: [null, null, { taxType: 'NOT_SEND' }, null, null],
    });

    // VAT at 0 % is still VAT: its exceptions stand, unlike a config without it.
    const zero = await t.owner().ebarimt.createConfig({
      ...settings(),
      name: 'Zero rate',
      merchantTin: '98765432102',
      hasVat: true,
      vatPercent: 0,
    });

    expect(await t.hr().ebarimt.taxInfo({ ebarimtId: zero.id, lines })).toMatchObject({
      taxInfo: { hasVat: true, vatPercent: 0, hasCtax: false },
      lines: [{ taxType: 'VAT_FREE' }, { ctaxPercent: 3 }, { taxType: 'NOT_SEND' }, null, {}],
    });
    // Its receipt follows the same: the juice carries no VAT and the kiosk's city tax.
    expect(
      await pay('k1', [{ productId: juice.id, quantity: 1, unitPrice: 10_100 }], kiosk.id),
    ).toMatchObject({ totalVAT: 0, totalCityTax: 1, receipts: [{ taxType: 'VAT_ABLE' }] });
    await expect(
      t.hr().ebarimt.taxInfo({ ebarimtId: 'nosuchconfig00000', lines }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('put a main product and its sub product on one line', async () => {
    const soda = await goods('Soda');
    const bottle = await goods('Bottle deposit');

    await expect(
      t.owner().ebarimt.createProductGroup({ mainProductId: soda.id, subProductId: soda.id }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    const group = await t
      .owner()
      .ebarimt.createProductGroup({ mainProductId: soda.id, subProductId: bottle.id });

    expect(group).toMatchObject({ isActive: true, sortOrder: 0 });
    await expect(
      t.owner().ebarimt.createProductGroup({ mainProductId: soda.id, subProductId: bottle.id }),
    ).rejects.toMatchObject({ code: 'TAKEN' });

    // Three sodas and two bottles: two pairs on one line, the third soda on its own.
    const lines = [
      { productId: soda.id, quantity: 3, unitPrice: 3_000 },
      { productId: bottle.id, quantity: 2, unitPrice: 500 },
    ];

    expect(await pay('g1', lines)).toMatchObject({
      totalAmount: 100,
      receipts: [
        {
          items: [
            { name: 'Soda', qty: 2, unitPrice: 35, totalAmount: 70 },
            { name: 'Soda', qty: 1, unitPrice: 30, totalAmount: 30 },
          ],
        },
      ],
    });

    // Turned off, the lines go as they are.
    await t.owner().ebarimt.updateProductGroup({
      id: group.id,
      group: { mainProductId: soda.id, subProductId: bottle.id, isActive: false },
    });
    expect((await pay('g2', lines))?.receipts).toMatchObject([
      {
        items: [
          { name: 'Soda', qty: 3 },
          { name: 'Bottle deposit', qty: 2 },
        ],
      },
    ]);

    await t.owner().ebarimt.removeProductGroup({ id: group.id });
    expect((await t.owner().ebarimt.productGroups({})).data).toEqual([]);
  });
});

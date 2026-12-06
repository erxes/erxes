import { msdOrders } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { msdOrderJob } from '~/modules/msdynamics/sync';
import { adminDb, useTestDatabase } from './db';
import { useDynamics } from './msdynamics';
import { settle } from './settle';
import { useTwoOrgs } from './support';

describe('Microsoft Dynamics', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, keys } = useDynamics();

  const paidInvoice = async (
    lines: { productId: string; quantity: number; unitPrice: number }[],
  ) => {
    const amount = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);

    const invoice = await t.hr().payments.createInvoice({
      amount,
      currency: 'MNT',
      description: 'Order #7',
      referenceType: 'order',
      referenceId: `o${amount}`,
      lines,
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    return invoice;
  };

  it('is connected with credentials Microsoft Dynamics takes', async () => {
    await expect(
      t.owner().integrations.connect({ key: 'msdynamics', name: 'Betastar', keys: keys('wrong') }),
    ).rejects.toMatchObject({ code: 'GATEWAY_REFUSED' });

    expect(
      await t.owner().integrations.connect({ key: 'msdynamics', name: 'Betastar', keys: keys() }),
    ).toMatchObject({ key: 'msdynamics', status: 'active' });
  });

  it('makes one sales order for a paid invoice, its lines by product code', async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });

    const phone = await t.owner().products.create({ kind: 'goods', name: 'Phone', code: 'P1' });
    const cover = await t.owner().products.create({ kind: 'goods', name: 'Case', code: 'C1' });

    await paidInvoice([
      { productId: phone.id, quantity: 2, unitPrice: 55_000 },
      { productId: cover.id, quantity: 1, unitPrice: 20_000 },
    ]);
    // Settling again sends nothing more: one order per invoice.
    await settle();

    // Delivered twice (a replayed payment, a job run again): still one order.
    const [sent] = (await t.owner().msdynamics.orders({ status: 'success' })).data;

    await msdOrderJob.enqueue(adminDb(), {
      orgId: t.ids.org,
      payload: { invoiceId: sent?.invoiceId ?? '' },
    });
    await settle();

    expect(fake.orders).toEqual([
      expect.objectContaining({
        Sell_to_Customer_No: 'CUST-POS',
        External_Document_No: 'o130000',
        Location_Code: 'MAIN',
        Payment_Method_Code: 'CASH',
        Sync_Type: 'POS',
        Prices_Including_VAT: true,
      }),
    ]);
    expect(fake.lines).toEqual([
      { Document_No: 'SO1', Type: 'Item', No: 'P1', Quantity: 2, Location_Code: 'MAIN' },
      { Document_No: 'SO1', Type: 'Item', No: 'C1', Quantity: 1, Location_Code: 'MAIN' },
    ]);
  });

  it('sends nothing for a product without a code', async () => {
    const cable = await t.owner().products.create({ kind: 'goods', name: 'Cable' });

    const invoice = await paidInvoice([{ productId: cable.id, quantity: 1, unitPrice: 5_000 }]);

    expect(fake.orders).toEqual([]);
    // Connected, so it was tried, and refused here for the missing code.
    expect(
      (await t.owner().msdynamics.orders({ status: 'failed' })).data.find(
        (order) => order.invoiceId === invoice.id,
      )?.error,
    ).toContain('without a code');
  });

  it('keeps one order when Microsoft Dynamics refuses a line', async () => {
    const charger = await t
      .owner()
      .products.create({ kind: 'goods', name: 'Charger', code: 'CH1' });

    fake.refuseLines = 'Item CH1 is blocked';
    await paidInvoice([{ productId: charger.id, quantity: 3, unitPrice: 9_000 }]);
    await settle();

    expect(fake.orders).toHaveLength(1);
    expect(fake.lines).toEqual([]);
  });

  it('sends nothing for an organisation without a connection', async () => {
    const lamp = await t.other().products.create({ kind: 'goods', name: 'Lamp', code: 'L1' });

    await t.other().integrations.connect({ key: 'test', name: 'Test', keys: {} });

    const invoice = await t.hr(t.ids.otherOrg).payments.createInvoice({
      amount: 7_000,
      currency: 'MNT',
      description: 'Order #1',
      referenceType: 'order',
      referenceId: 'other-1',
      lines: [{ productId: lamp.id, quantity: 1, unitPrice: 7_000 }],
    });

    await t.other().payments.payTestInvoice({ id: invoice.id });
    await settle();

    expect(fake.orders).toEqual([]);
  });

  it('lists the orders, and sends a failed one again once it can go', async () => {
    const { data } = await t.owner().msdynamics.orders({});

    // Newest first: the refused line, the product without a code, the one sent.
    expect(data.map(({ status, orderNo }) => [status, orderNo])).toEqual([
      ['failed', 'SO1'],
      ['failed', null],
      ['success', 'SO1'],
    ]);
    expect(data[1]?.error).toContain('without a code');

    // Made in Microsoft Dynamics, only its lines failed: finished there, not sent again.
    await expect(
      t.owner().msdynamics.resendOrder({ invoiceId: data[0]?.invoiceId ?? '' }),
    ).rejects.toMatchObject({ code: 'NOT_FAILED' });

    const [cable] = (await t.owner().products.list({ search: 'Cable' })).data;

    await t.owner().products.update({ id: cable?.id ?? '', code: 'CB1' });
    await t.owner().msdynamics.resendOrder({ invoiceId: data[1]?.invoiceId ?? '' });
    await settle();

    expect(fake.orders.at(-1)).toMatchObject({ External_Document_No: 'o5000' });
    expect((await t.owner().msdynamics.orders({ status: 'failed' })).data).toHaveLength(1);
  });

  it('never sends an order again by itself when it went out without an answer', async () => {
    const wine = await t.owner().products.create({ kind: 'goods', name: 'Wine', code: 'W1' });

    fake.dropOrders = true;

    const invoice = await paidInvoice([{ productId: wine.id, quantity: 1, unitPrice: 31_000 }]);

    await settle();

    // Taken once and not tried again: it may be there.
    expect(fake.orders).toHaveLength(1);

    const order = (await t.owner().msdynamics.orders({ status: 'failed' })).data.find(
      (row) => row.invoiceId === invoice.id,
    );

    expect(order).toMatchObject({ orderNo: null, mayExist: true });
    expect(order?.error).toContain('may have made this order');
    await expect(t.owner().msdynamics.resendOrder({ invoiceId: invoice.id })).rejects.toMatchObject(
      { code: 'NOT_FAILED' },
    );

    // Someone looked and it isn't there: it goes again.
    fake.dropOrders = false;
    await t.owner().msdynamics.resendOrder({ invoiceId: invoice.id, confirmed: true });
    await settle();

    expect(fake.orders).toHaveLength(2);
    expect(
      (await t.owner().msdynamics.orders({ status: 'success' })).data.some(
        (row) => row.invoiceId === invoice.id && row.orderNo === 'SO2',
      ),
    ).toBe(true);
  });

  it('shows a send cut off after it went out as failed, sent again once confirmed', async () => {
    const vodka = await t.owner().products.create({ kind: 'goods', name: 'Vodka', code: 'V1' });
    const invoice = await paidInvoice([{ productId: vodka.id, quantity: 1, unitPrice: 41_000 }]);
    const sent = fake.orders.length;

    // A restart while Microsoft Dynamics was making it: pending, posted, never answered.
    await adminDb()
      .update(msdOrders)
      .set({
        status: 'pending',
        orderNo: null,
        postedAt: sql`now() - interval '10 minutes'`,
        updatedAt: sql`now() - interval '10 minutes'`,
      })
      .where(eq(msdOrders.invoiceId, invoice.id));

    const order = (await t.owner().msdynamics.orders({ status: 'failed' })).data.find(
      (row) => row.invoiceId === invoice.id,
    );

    expect(order).toMatchObject({ status: 'failed', orderNo: null, mayExist: true });
    expect(order?.error).toContain('Cut off');
    await expect(t.owner().msdynamics.resendOrder({ invoiceId: invoice.id })).rejects.toMatchObject(
      { code: 'NOT_FAILED' },
    );

    await t.owner().msdynamics.resendOrder({ invoiceId: invoice.id, confirmed: true });
    await settle();

    expect(fake.orders).toHaveLength(sent + 1);
    expect(
      (await t.owner().msdynamics.orders({ status: 'success' })).data.some(
        (row) => row.invoiceId === invoice.id,
      ),
    ).toBe(true);
  });

  it('makes no order for an invoice that sells no products', async () => {
    const invoice = await t.hr().payments.createInvoice({
      amount: 4_000,
      currency: 'MNT',
      description: 'Delivery',
      referenceType: 'order',
      referenceId: 'delivery-1',
      lines: [{ name: 'Delivery', quantity: 1, unitPrice: 4_000 }],
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    expect(
      (await t.owner().msdynamics.orders({})).data.some((row) => row.invoiceId === invoice.id),
    ).toBe(false);
  });
});

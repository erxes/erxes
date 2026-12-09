import { ebarimtReceipts, newId, paymentInvoices } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { adminDb, useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { makeDue, settle } from './settle';
import { useTwoOrgs } from './support';

const cash = (referenceId: string) => ({
  method: 'cash' as const,
  amount: 20_000,
  currency: 'MNT',
  description: `Sale ${referenceId}`,
  referenceType: 'order',
  referenceId,
  dedupeKey: `sale-${referenceId}`,
});

/** A bill number (ДДТД) as the eBarimt portal shows one: 33 digits. */
const PORTAL_BILL = '037900846788001094060011200061234';

/** A promise that stays pending until `open()`. */
const gate = () => {
  let resolve: (() => void) | undefined;

  const closed = new Promise<void>((done) => {
    resolve = done;
  });

  return { closed, open: () => resolve?.() };
};

/** Runs everything queued, retries included. */
const runAll = async () => {
  await settle();
  await makeDue();
  await settle();
};

/**
 * A receipt PosAPI may have issued without saying so is never sent again on its own: a second
 * bill for one sale is worse than a missing one. Staff check the eBarimt portal and send it again.
 */
describe('unconfirmed ebarimt receipts', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  beforeAll(async () => {
    await saveEbarimt(t.owner(), settings());
  });

  const receiptsOf = async (invoiceId: string) =>
    (await t.owner().ebarimt.receipts({ invoiceId })).data;

  let silentId = '';

  // `gateway`: a proxy in front of PosAPI answers 502 with a body that reads like a refusal;
  // `nameless`: a SUCCESS that names no bill.
  it.each([
    ['cut', 200],
    ['garbled', 200],
    ['gateway', 200],
    ['nameless', 200],
    ['nameless', 502],
  ] as const)(
    'keeps a receipt whose answer was %s (HTTP %i) as unconfirmed',
    async (lose, status) => {
      const before = fake.bills;

      fake.lose = lose;
      fake.status = status;

      const invoice = await t.hr().payments.recordPayment(cash(`lost-${lose}-${status}`));

      try {
        await runAll();
      } finally {
        fake.lose = null;
        fake.status = 200;
      }

      await t.owner().ebarimt.sync({ invoiceId: invoice.id });
      await runAll();
      expect(await receiptsOf(invoice.id)).toMatchObject([
        { kind: 'put', status: 'unconfirmed', inactiveAt: null },
      ]);
      expect(fake.bills).toBe(before + 1);
    },
  );

  it('records a bill PosAPI answered for, whatever the HTTP status a gateway put on it', async () => {
    const before = fake.bills;

    fake.status = 502;

    const invoice = await t.hr().payments.recordPayment(cash('gateway-success'));

    try {
      await runAll();
    } finally {
      fake.status = 200;
    }

    expect(await receiptsOf(invoice.id)).toMatchObject([
      { kind: 'put', status: 'success', billId: `BILL${before + 1}`, inactiveAt: null },
    ]);
    expect(fake.bills).toBe(before + 1);
  });

  it('keeps a receipt PosAPI took but never answered for as unconfirmed, and sends it no more', async () => {
    const before = { bills: fake.bills, puts: fake.puts.length };

    fake.lose = 'silent';

    const invoice = await t.hr().payments.recordPayment(cash('u1'));

    silentId = invoice.id;

    try {
      await runAll();
    } finally {
      fake.lose = null;
    }

    const [receipt] = await receiptsOf(invoice.id);

    expect(receipt).toMatchObject({ kind: 'put', status: 'unconfirmed', inactiveAt: null });
    expect(receipt?.error).toContain('eBarimt portal');
    expect(fake.bills).toBe(before.bills + 1);

    // Asked again every way there is: nothing more is sent.
    await t.owner().ebarimt.sync({ invoiceId: invoice.id });
    await t.hr().payments.recordPayment(cash('u1'));
    await runAll();
    expect(fake.puts).toHaveLength(before.puts + 1);
    expect(fake.bills).toBe(before.bills + 1);
    expect(await receiptsOf(invoice.id)).toMatchObject([
      { id: receipt?.id, status: 'unconfirmed' },
    ]);
  });

  it('sends each receipt on a connection of its own, never a kept-alive one', async () => {
    const puts = fake.puts.length;
    const sockets = fake.putSockets.size;

    // One after the other, so a kept-alive socket would be free to take the second.
    await t.hr().payments.recordPayment(cash('fresh-1'));
    await runAll();
    await t.hr().payments.recordPayment(cash('fresh-2'));
    await runAll();
    expect(fake.puts).toHaveLength(puts + 2);
    expect(fake.putSockets.size).toBe(sockets + 2);
  });

  it('sends a receipt that never reached PosAPI again on its own', async () => {
    const before = { bills: fake.bills, puts: fake.puts.length };

    await saveEbarimt(t.owner(), { ...settings(), posApiUrl: 'http://127.0.0.1:1/posapi' });

    const invoice = await t.hr().payments.recordPayment(cash('u2'));

    await settle();
    expect(await receiptsOf(invoice.id)).toMatchObject([{ kind: 'put', status: 'failed' }]);

    await saveEbarimt(t.owner(), settings());
    await runAll();
    expect(await receiptsOf(invoice.id)).toMatchObject([{ kind: 'put', status: 'success' }]);
    expect(fake.puts).toHaveLength(before.puts + 1);
    expect(fake.bills).toBe(before.bills + 1);
  });

  it('lets no second sync send while the first one’s receipt is unconfirmed', async () => {
    const before = fake.bills;

    const invoice = await t.hr().payments.recordPayment({
      ...cash('u-twice'),
      taxBuyer: { companyNo: '1234567' },
    });

    // Two syncs at once: the first sends and loses the answer, the second looks the company up
    // until then and only then takes the invoice.
    await t.owner().ebarimt.sync({ invoiceId: invoice.id });
    await t.owner().ebarimt.sync({ invoiceId: invoice.id });

    const lookups = gate();

    fake.lookupsBeforeHold = 1;
    fake.hold = lookups.closed;
    fake.lose = 'cut';

    try {
      const running = settle();

      await expect
        .poll(async () => (await receiptsOf(invoice.id))[0]?.status, { timeout: 30_000 })
        .toBe('unconfirmed');
      fake.lose = null;
      lookups.open();
      await running;
    } finally {
      fake.lookupsBeforeHold = Infinity;
      fake.lose = null;
      lookups.open();
    }

    await runAll();
    expect(fake.bills).toBe(before + 1);
    expect(await receiptsOf(invoice.id)).toMatchObject([{ kind: 'put', status: 'unconfirmed' }]);
  });

  it('holds a receipt cut off mid-send as unconfirmed, and sends no return or replacement for it', async () => {
    const puts = fake.puts.length;
    const deletes = fake.deletes.length;
    const invoice = await t.hr().payments.recordPayment(cash('u3'));

    // A sync that crashed while PosAPI had the receipt, ten minutes ago.
    const [row] = await adminDb()
      .select({ orgId: paymentInvoices.orgId })
      .from(paymentInvoices)
      .where(eq(paymentInvoices.id, invoice.id));

    const stuck = newId();

    await adminDb()
      .insert(ebarimtReceipts)
      .values({
        id: stuck,
        orgId: row?.orgId ?? '',
        invoiceId: invoice.id,
        kind: 'put',
        status: 'pending',
        buyerType: 'B2C_RECEIPT',
        totalAmount: 20_000,
        createdAt: sql`now() - interval '10 minutes'`,
        updatedAt: sql`now() - interval '10 minutes'`,
      });
    await runAll();
    expect(await receiptsOf(invoice.id)).toMatchObject([{ id: stuck, status: 'unconfirmed' }]);
    expect(fake.puts).toHaveLength(puts);

    await t.hr().payments.refund({
      id: invoice.id,
      amount: 5_000,
      reason: 'One item back',
      manual: true,
    });
    await runAll();

    const receipts = await receiptsOf(invoice.id);

    expect(receipts).toMatchObject([{ id: stuck, status: 'unconfirmed' }]);
    expect(receipts[0]?.error).toContain('waits');
    expect(fake.puts).toHaveLength(puts);
    expect(fake.deletes).toHaveLength(deletes);
  });

  it('sends an unconfirmed receipt again once staff ask, exactly once', async () => {
    const [held] = await receiptsOf(silentId);
    const puts = fake.puts.length;

    await expect(t.other().ebarimt.sendAgain({ id: held?.id ?? '' })).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });

    await t.owner().ebarimt.sendAgain({ id: held?.id ?? '' });
    await runAll();

    const receipts = await receiptsOf(silentId);

    expect(receipts).toMatchObject([
      { kind: 'put', status: 'success', inactiveAt: null },
      { id: held?.id, status: 'unconfirmed' },
    ]);
    expect(receipts[1]?.inactiveAt).not.toBeNull();
    expect(fake.puts).toHaveLength(puts + 1);

    // Only an unconfirmed receipt still in force goes again.
    await expect(t.owner().ebarimt.sendAgain({ id: held?.id ?? '' })).rejects.toMatchObject({
      status: 409,
      code: 'RECEIPT_NOT_UNCONFIRMED',
    });
    await expect(t.owner().ebarimt.sendAgain({ id: receipts[0]?.id ?? '' })).rejects.toMatchObject({
      status: 409,
      code: 'RECEIPT_NOT_UNCONFIRMED',
    });
  });

  it('records the bill the eBarimt portal shows, then returns that one on a refund', async () => {
    fake.lose = 'cut';

    const invoice = await t.hr().payments.recordPayment(cash('portal'));

    try {
      await runAll();
    } finally {
      fake.lose = null;
    }

    await t.hr().payments.refund({ id: invoice.id, reason: 'All back', manual: true });
    await runAll();

    const [held] = await receiptsOf(invoice.id);
    const before = { puts: fake.puts.length, deletes: fake.deletes.length };
    const bill = { id: held?.id ?? '', billId: PORTAL_BILL, billDate: '2026-12-06 10:15:00' };

    expect(held?.status).toBe('unconfirmed');
    expect(held?.error).toContain('waits');
    await expect(t.other().ebarimt.markIssued(bill)).rejects.toMatchObject({ status: 404 });
    await expect(t.owner().ebarimt.markIssued({ ...bill, billId: 'BILL1' })).rejects.toMatchObject({
      status: 400,
    });

    await t.owner().ebarimt.markIssued({ ...bill, lottery: 'AB 12345678' });
    // Sent twice: the second finds it recorded as entered, and queues the invoice's sync again,
    // in case the first one's was lost.
    await adminDb().execute(sql`delete from core_queue.job where name = 'ebarimt.sync'`);
    await t.owner().ebarimt.markIssued({ ...bill, lottery: 'AB 12345678' });
    await expect(
      t.owner().ebarimt.markIssued({ ...bill, billDate: '2026-12-06 10:16:00' }),
    ).rejects.toMatchObject({ status: 409, code: 'RECEIPT_NOT_UNCONFIRMED' });
    const [entered] = await receiptsOf(invoice.id);

    expect(entered).toMatchObject({ status: 'success', billId: PORTAL_BILL, error: null });
    // Its lottery number prints, and is listed nowhere.
    expect((await t.owner().ebarimt.printReceipt({ id: entered?.id ?? '' })).html).toContain(
      'AB 12345678',
    );

    await runAll();
    expect(fake.puts).toHaveLength(before.puts);
    expect(fake.deletes.slice(before.deletes)).toEqual([
      { id: PORTAL_BILL, date: '2026-12-06 10:15:00' },
    ]);
    expect(await receiptsOf(invoice.id)).toMatchObject([
      { kind: 'return', status: 'success' },
      { kind: 'put', status: 'success', billId: PORTAL_BILL },
    ]);
  });

  it('counts every unconfirmed receipt still in force as needing attention', async () => {
    const { data } = await t.owner().ebarimt.receipts({ status: 'unconfirmed' });
    const waiting = data.filter((receipt) => receipt.inactiveAt === null).length;

    const integration = (await t.owner().integrations.list()).data.find(
      ({ key }) => key === 'ebarimt',
    );

    expect(waiting).toBeGreaterThan(0);
    expect(data.length).toBeGreaterThan(waiting);
    expect(integration?.status).toEqual({ state: 'attention', count: waiting });
  });
});

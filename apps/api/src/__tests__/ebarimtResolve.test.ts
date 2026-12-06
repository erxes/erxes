import { ebarimtReceipts } from '@erxes/core-db';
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

const bill = (id: string, minute = 15) => ({
  id,
  billId: PORTAL_BILL,
  billDate: `2026-12-06 10:${minute}:00`,
});

const runAll = async () => {
  await settle();
  await makeDue();
  await settle();
};

/** Two resolutions at once: one goes through, the other is told the receipt is resolved. */
const oneWins = async (calls: Promise<unknown>[]) => {
  const results = await Promise.allSettled(calls);
  const lost = results.filter((result) => result.status === 'rejected');

  expect(lost).toHaveLength(1);
  expect(lost[0]?.reason).toMatchObject({ status: 409, code: 'RECEIPT_NOT_UNCONFIRMED' });

  return results.findIndex((result) => result.status === 'fulfilled');
};

/** Staff resolve an unconfirmed receipt once: a second resolution, or a late answer, loses. */
describe('resolving unconfirmed ebarimt receipts', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, settings } = usePosApi();

  beforeAll(async () => {
    await saveEbarimt(t.owner(), settings());
  });

  const receiptsOf = async (invoiceId: string) =>
    (await t.owner().ebarimt.receipts({ invoiceId })).data;

  /** A sale whose receipt PosAPI took but whose answer was cut: its receipt's id. */
  const unconfirmed = async (referenceId: string) => {
    fake.lose = 'cut';

    const invoice = await t.hr().payments.recordPayment(cash(referenceId));

    try {
      await runAll();
    } finally {
      fake.lose = null;
    }

    const [held] = await receiptsOf(invoice.id);

    expect(held).toMatchObject({ status: 'unconfirmed' });

    return { invoiceId: invoice.id, id: held?.id ?? '' };
  };

  it('lets only one of two staff resolving a receipt at once go through', async () => {
    const first = await unconfirmed('race-1');

    const won = await oneWins([
      t.owner().ebarimt.markIssued(bill(first.id)),
      t.owner().ebarimt.sendAgain({ id: first.id }),
    ]);

    const [held] = (await receiptsOf(first.invoiceId)).filter(({ id }) => id === first.id);

    expect(held).toMatchObject(
      won === 0 ? { status: 'success', inactiveAt: null } : { status: 'unconfirmed' },
    );
    expect(held?.inactiveAt === null).toBe(won === 0);

    const second = await unconfirmed('race-2');

    const date = await oneWins([
      t.owner().ebarimt.markIssued(bill(second.id, 15)),
      t.owner().ebarimt.markIssued(bill(second.id, 16)),
    ]);

    expect((await receiptsOf(second.invoiceId))[0]).toMatchObject({
      status: 'success',
      billDate: bill(second.id, date === 0 ? 15 : 16).billDate,
    });
  });

  it('keeps the bill staff recorded when PosAPI answers after the send was given up on', async () => {
    const puts = fake.puts.length;
    let answer: (() => void) | undefined;

    fake.holdPuts = new Promise<void>((resolve) => {
      answer = resolve;
    });

    const invoice = await t.hr().payments.recordPayment(cash('late'));
    const running = settle();

    try {
      await expect.poll(() => fake.puts.length, { timeout: 30_000 }).toBe(puts + 1);

      const [sending] = await receiptsOf(invoice.id);
      const id = sending?.id ?? '';

      expect(sending).toMatchObject({ status: 'pending' });
      await expect(t.owner().ebarimt.markIssued(bill(id))).rejects.toMatchObject({ status: 409 });

      // What a sync makes of a send still pending after five minutes (the worker runs one batch at
      // a time, so the next sync waits for this one): unconfirmed. Staff find its bill on the portal.
      await adminDb()
        .update(ebarimtReceipts)
        .set({ status: 'unconfirmed', error: 'the send was cut off' })
        .where(eq(ebarimtReceipts.id, id));
      await t.owner().ebarimt.markIssued(bill(id));
    } finally {
      answer?.();
      fake.holdPuts = Promise.resolve();
    }

    await running;
    await runAll();
    expect(await receiptsOf(invoice.id)).toMatchObject([
      { kind: 'put', status: 'success', billId: PORTAL_BILL, inactiveAt: null },
    ]);
    expect(fake.puts).toHaveLength(puts + 1);
  });

  it('records a portal bill while the config is off, but sends nothing again until it is on', async () => {
    const first = await unconfirmed('off-1');
    const second = await unconfirmed('off-2');
    const puts = fake.puts.length;

    // A date the portal can't show is refused before anything is recorded.
    for (const billDate of ['2026-02-30 12:00:00', '2026-12-06 24:00:00']) {
      await expect(
        t.owner().ebarimt.markIssued({ ...bill(second.id), billDate }),
      ).rejects.toMatchObject({ status: 400 });
    }

    await saveEbarimt(t.owner(), { ...settings(), status: 'disabled' });

    try {
      await expect(t.owner().ebarimt.sendAgain({ id: first.id })).rejects.toMatchObject({
        status: 409,
        code: 'EBARIMT_NOT_SET_UP',
        message: 'The eBarimt config "Main shop" is turned off (Settings › Integrations)',
      });
      await t.owner().ebarimt.markIssued(bill(second.id));
      await runAll();
    } finally {
      await saveEbarimt(t.owner(), { ...settings(), status: 'active' });
    }

    expect(await receiptsOf(first.invoiceId)).toMatchObject([
      { id: first.id, status: 'unconfirmed', inactiveAt: null },
    ]);
    expect(await receiptsOf(second.invoiceId)).toMatchObject([
      { id: second.id, status: 'success', billId: PORTAL_BILL },
    ]);
    expect(fake.puts).toHaveLength(puts);
  });

  it('sends again only while the config that issued the receipt in force is on', async () => {
    const sale = await t.hr().payments.recordPayment(cash('moved'));

    await runAll();

    const main = (await t.owner().ebarimt.configs()).data.find((row) => row.isDefault);

    const popUp = await t
      .owner()
      .ebarimt.createConfig({ ...settings(), name: 'Pop-up', isDefault: true });

    try {
      // The refund's receipt replaces the sale's, so it goes through the sale's config.
      fake.lose = 'cut';
      await t.hr().payments.refund({ id: sale.id, amount: 5_000, reason: 'Late', manual: true });

      try {
        await runAll();
      } finally {
        fake.lose = null;
      }

      const [held] = await receiptsOf(sale.id);

      expect(held).toMatchObject({ status: 'unconfirmed' });
      await t
        .owner()
        .ebarimt.updateConfig({ ...settings(), id: main?.id ?? '', status: 'disabled' });
      await expect(t.owner().ebarimt.sendAgain({ id: held?.id ?? '' })).rejects.toMatchObject({
        status: 409,
        code: 'EBARIMT_NOT_SET_UP',
        message: 'The eBarimt config "Main shop" is turned off (Settings › Integrations)',
      });
      expect((await receiptsOf(sale.id))[0]).toMatchObject({ id: held?.id, inactiveAt: null });
    } finally {
      await t.owner().ebarimt.updateConfig({
        ...settings(),
        id: main?.id ?? '',
        status: 'active',
        isDefault: true,
      });
      await t.owner().ebarimt.removeConfig({ id: popUp.id });
    }
  });

  it('returns no receipt recorded without its bill unless PosAPI is told', async () => {
    const sale = await t.hr().payments.recordPayment(cash('billless'));

    await runAll();

    const [put] = await receiptsOf(sale.id);
    const deletes = fake.deletes.length;

    // As one recorded before PosAPI's answers had to name a bill.
    await adminDb()
      .update(ebarimtReceipts)
      .set({ billId: null, billDate: null })
      .where(eq(ebarimtReceipts.id, put?.id ?? ''));
    await t.hr().payments.refund({ id: sale.id, reason: 'All back', manual: true });
    await runAll();

    const receipts = await receiptsOf(sale.id);

    expect(receipts.find((row) => row.kind === 'return')).toMatchObject({
      status: 'failed',
      error: 'The receipt names no eBarimt bill to return: return it on the eBarimt portal',
    });
    expect(receipts.find((row) => row.kind === 'put')).toMatchObject({ inactiveAt: null });
    expect(fake.deletes).toHaveLength(deletes);
  });

  it('records a return PosAPI answered for after a sync gave it up', async () => {
    const sale = await t.hr().payments.recordPayment(cash('late-return'));

    await runAll();

    const deletes = fake.deletes.length;
    let answer: (() => void) | undefined;

    fake.holdDeletes = new Promise((done) => {
      answer = done;
    });
    await t.hr().payments.refund({ id: sale.id, reason: 'All back', manual: true });

    const running = settle();

    try {
      await expect.poll(() => fake.deletes.length, { timeout: 30_000 }).toBe(deletes + 1);

      const back = (await receiptsOf(sale.id)).find((row) => row.kind === 'return');

      expect(back).toMatchObject({ status: 'pending' });
      // What a sync makes of a return still pending after five minutes.
      await adminDb()
        .update(ebarimtReceipts)
        .set({ status: 'failed', error: 'Interrupted before PosAPI answered' })
        .where(eq(ebarimtReceipts.id, back?.id ?? ''));
    } finally {
      answer?.();
      fake.holdDeletes = Promise.resolve();
    }

    await running;
    await runAll();

    const receipts = await receiptsOf(sale.id);

    expect(receipts.find((row) => row.kind === 'return')).toMatchObject({ status: 'success' });
    expect(receipts.find((row) => row.kind === 'put')?.inactiveAt).not.toBeNull();
    expect(fake.deletes).toHaveLength(deletes + 1);
  });

  it('syncs again once a late return answer takes out the receipt a sync relied on', async () => {
    const sale = await t.hr().payments.recordPayment(cash('late-return-on-again'));

    await runAll();

    const [first] = await receiptsOf(sale.id);
    const puts = fake.puts.length;
    let answer: (() => void) | undefined;

    fake.holdDeletes = new Promise((done) => {
      answer = done;
    });
    await t.hr().ebarimt.setBuyer({ invoiceId: sale.id, taxReceipt: false });

    const running = settle();
    let meanwhile: Promise<void> | undefined;

    try {
      await expect
        .poll(async () => (await receiptsOf(sale.id)).some((row) => row.kind === 'return'), {
          timeout: 30_000,
        })
        .toBe(true);

      const back = (await receiptsOf(sale.id)).find((row) => row.kind === 'return');

      // The sweep takes the return as failed; staff turn the receipt back on, and that sync (on a
      // second worker, as another replica's) finds the first receipt in force: nothing to do.
      await adminDb()
        .update(ebarimtReceipts)
        .set({ status: 'failed', error: 'Interrupted before PosAPI answered' })
        .where(eq(ebarimtReceipts.id, back?.id ?? ''));
      await t.hr().ebarimt.setBuyer({ invoiceId: sale.id, taxReceipt: true });
      meanwhile = settle();
      await expect.poll(syncsLeft, { timeout: 30_000 }).toBe(1);
      expect(fake.puts).toHaveLength(puts);
    } finally {
      answer?.();
      fake.holdDeletes = Promise.resolve();
    }

    await Promise.all([running, meanwhile]);
    await runAll();

    const receipts = await receiptsOf(sale.id);

    expect(receipts.find((row) => row.id === first?.id)?.inactiveAt).not.toBeNull();
    expect(receipts.find((row) => row.kind === 'return')).toMatchObject({ status: 'success' });
    expect(receipts.filter((row) => row.kind === 'put' && row.inactiveAt === null)).toMatchObject([
      { status: 'success' },
    ]);
    expect(fake.puts).toHaveLength(puts + 1);
  });
});

/** pg-boss's states of a job not finished yet: new, waiting for its retry, or running. */
const UNFINISHED = ['created', 'retry', 'active'];

/** eBarimt syncs not finished yet. */
const syncsLeft = async () => {
  const { rows } = await adminDb().execute<{ left: number }>(sql`
    select count(*)::int as left from core_queue.job
    where name = 'ebarimt.sync' and state::text in (${sql.join(
      UNFINISHED.map((state) => sql`${state}`),
      sql`, `,
    )})
  `);

  return rows[0]?.left ?? 0;
};

import { describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

/** Payments taken outside a gateway: cash, a card terminal, a bank transfer. */
describe('recorded payments', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const cash = {
    method: 'cash' as const,
    amount: 50_000,
    description: 'Order #r1',
    referenceType: 'order',
    referenceId: 'r1',
    dedupeKey: 'order-r1',
  };

  const record = (
    method: 'cash' | 'card' | 'transfer',
    split: { method: 'cash' | 'card' | 'transfer'; amount: number }[],
  ) =>
    t.hr().payments.recordPayment({ ...cash, referenceId: 'r5', dedupeKey: 'r5', method, split });

  it('records a payment as paid without a gateway and announces it', async () => {
    const invoice = await t.hr().payments.recordPayment(cash);

    expect(invoice).toMatchObject({
      status: 'paid',
      method: 'cash',
      gatewayId: null,
      gatewayKind: null,
      source: 'hr',
      paidAmount: 50_000,
    });
    // Retry-safe.
    expect((await t.hr().payments.recordPayment(cash)).id).toBe(invoice.id);

    const events = await t.owner().events.list({ type: 'core.payment.paid' });

    expect(events.data).toHaveLength(1);
    expect(events.data[0]?.payload).toMatchObject({
      invoiceId: invoice.id,
      method: 'cash',
      paidAmount: 50_000,
      gateway: null,
    });
    expect((await t.owner().payments.invoices({})).data.map((row) => row.id)).toContain(invoice.id);
    // The other organisation sees none of it.
    expect((await t.other().payments.invoices({})).data).toEqual([]);
  });

  it('stores a split and returns it on the dedupe replay', async () => {
    const split = [
      { method: 'cash' as const, amount: 30_000 },
      { method: 'card' as const, amount: 20_000 },
    ];

    const input = { ...cash, referenceId: 'r3', dedupeKey: 'r3', split };
    const invoice = await t.hr().payments.recordPayment(input);

    expect(invoice).toMatchObject({ method: 'cash', methodSplit: split });

    const replay = await t.hr().payments.recordPayment(input);

    expect(replay).toMatchObject({ id: invoice.id, methodSplit: split });
    // A retry that changed the split still gets the payment stored first, as for any other field.
    await expect(
      t.hr().payments.recordPayment({
        ...input,
        split: [
          { method: 'cash', amount: 1_000 },
          { method: 'card', amount: 1_000 },
        ],
      }),
    ).resolves.toMatchObject({ id: invoice.id, methodSplit: split });
    expect((await t.hr().payments.recordPayment({ ...cash })).methodSplit).toBeNull();

    // Its events carry the split too.
    for (const type of ['core.payment.created', 'core.payment.paid'] as const) {
      const events = (await t.owner().events.list({ type })).data;

      expect(events.find((event) => event.payload.invoiceId === invoice.id)?.payload).toMatchObject(
        { method: 'cash', methodSplit: split },
      );
    }
  });

  it('refuses a split that does not add up to the amount', async () => {
    await expect(
      t.hr().payments.recordPayment({
        ...cash,
        referenceId: 'r4',
        dedupeKey: 'r4',
        split: [
          { method: 'cash', amount: 30_000 },
          { method: 'card', amount: 10_000 },
        ],
      }),
    ).rejects.toMatchObject({ status: 400, code: 'SPLIT_MISMATCH' });
  });

  it('refuses a split that repeats a method or whose method is not its largest share', async () => {
    await expect(
      record('cash', [
        { method: 'cash', amount: 30_000 },
        { method: 'cash', amount: 20_000 },
      ]),
    ).rejects.toMatchObject({ status: 400, code: 'SPLIT_MISMATCH' });
    await expect(
      record('card', [
        { method: 'cash', amount: 30_000 },
        { method: 'card', amount: 20_000 },
      ]),
    ).rejects.toMatchObject({ status: 400, code: 'SPLIT_MISMATCH' });
    await expect(
      record('transfer', [
        { method: 'cash', amount: 30_000 },
        { method: 'card', amount: 20_000 },
      ]),
    ).rejects.toMatchObject({ status: 400, code: 'SPLIT_MISMATCH' });
    // A tie: either method may be the one named.
    await expect(
      record('card', [
        { method: 'cash', amount: 25_000 },
        { method: 'card', amount: 25_000 },
      ]),
    ).resolves.toMatchObject({ method: 'card' });
  });

  it('is refused to members without payments.manage', async () => {
    await expect(
      t.member().payments.recordPayment({ ...cash, dedupeKey: 'member' }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('refunds only as money given back outside erxes, and has nothing to cancel', async () => {
    const invoice = await t
      .owner()
      .payments.recordPayment({ ...cash, method: 'transfer', referenceId: 'r2', dedupeKey: 'r2' });

    expect(invoice.refundable).toMatchObject({ amount: 50_000, gateway: 'none' });
    await expect(
      t.owner().payments.refund({ id: invoice.id, amount: 10_000, reason: 'Damaged' }),
    ).rejects.toMatchObject({ code: 'PARTIAL_NOT_SUPPORTED' });
    await expect(t.owner().payments.cancelInvoice({ id: invoice.id })).rejects.toMatchObject({
      code: 'NOT_PENDING',
    });

    const { refund, invoice: after } = await t
      .owner()
      .payments.refund({ id: invoice.id, amount: 10_000, reason: 'Damaged', manual: true });

    expect(refund).toMatchObject({ status: 'succeeded', method: 'manual' });
    expect(after).toMatchObject({ status: 'paid', refundedAmount: 10_000 });
  });
});

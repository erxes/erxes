import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

/** Invoices brought over from old erxes: kept as they ended there, the gateway never asked. */
describe('imported invoices', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let gatewayId = '';

  beforeAll(async () => {
    gatewayId = (await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} })).id;
  });

  const old = () => ({
    gatewayId,
    amount: 450_000_00,
    description: 'Folio F-1',
    referenceType: 'pms_folio',
    referenceId: 'f1',
    createdAt: '2026-01-06T04:00:00.000Z',
    dedupeKey: 'legacy:inv1',
  });

  it('keeps a paid invoice at its own times, quietly and once', async () => {
    const paid = { ...old(), status: 'paid' as const, paidAt: '2026-01-06T04:05:00.000Z' };
    const invoice = await t.owner().payments.importInvoice(paid);

    expect(invoice).toMatchObject({
      status: 'paid',
      method: 'gateway',
      gatewayId,
      paidAmount: 450_000_00,
      taxReceipt: false,
    });
    expect(new Date(invoice.createdAt).toISOString()).toBe(paid.createdAt);
    expect(new Date(invoice.paidAt ?? 0).toISOString()).toBe(paid.paidAt);
    // Retry-safe.
    expect((await t.owner().payments.importInvoice(paid)).id).toBe(invoice.id);
    // Nothing is announced: no receipt, webhook or plugin acts on it again.
    expect((await t.owner().events.list({ type: 'core.payment.paid' })).data).toEqual([]);
    expect((await t.other().payments.invoices({})).data).toEqual([]);
  });

  it('keeps a cancelled invoice cancelled', async () => {
    const invoice = await t
      .owner()
      .payments.importInvoice({ ...old(), status: 'cancelled', dedupeKey: 'legacy:inv2' });

    expect(invoice).toMatchObject({ status: 'cancelled', paidAmount: 0, paidAt: null });
    await expect(t.owner().payments.cancelInvoice({ id: invoice.id })).rejects.toMatchObject({
      code: 'NOT_PENDING',
    });
  });

  it('refuses a paid invoice with no paid time, an unknown gateway, and members', async () => {
    await expect(
      t.owner().payments.importInvoice({ ...old(), status: 'paid', dedupeKey: 'legacy:inv3' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      t.owner().payments.importInvoice({
        ...old(),
        status: 'cancelled',
        gatewayId: 'nOsUcHgAtEwAy1234',
        dedupeKey: 'legacy:inv4',
      }),
    ).rejects.toMatchObject({ code: 'NO_GATEWAY' });
    await expect(
      t
        .member()
        .payments.importInvoice({ ...old(), status: 'cancelled', dedupeKey: 'legacy:inv5' }),
    ).rejects.toMatchObject({ status: 403 });
  });
});

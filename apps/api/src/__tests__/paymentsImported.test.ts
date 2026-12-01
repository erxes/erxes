import { ImportedInvoice } from '@erxes/core-contract';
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
    const paid = {
      ...old(),
      status: 'paid' as const,
      paidAt: '2026-01-06T04:05:00.000Z',
      metadata: { legacyInvoice: 'inv1' },
    };

    const invoice = await t.owner().payments.importInvoice({ ...paid, id: 'oLdMoNgOiNvOiCe01' });

    expect(invoice).toMatchObject({
      id: 'oLdMoNgOiNvOiCe01',
      status: 'paid',
      method: 'gateway',
      gatewayId,
      paidAmount: 450_000_00,
      taxReceipt: false,
      // The gateway never gave it a payment id, so only a manual refund is offered.
      refundable: { amount: 450_000_00, gateway: 'none' },
    });
    expect(new Date(invoice.createdAt).toISOString()).toBe(paid.createdAt);
    expect(new Date(invoice.paidAt ?? 0).toISOString()).toBe(paid.paidAt);
    // Retry-safe, even when the retry names a gateway that is gone since.
    expect((await t.owner().payments.importInvoice(paid)).id).toBe(invoice.id);
    expect(
      (await t.owner().payments.importInvoice({ ...paid, gatewayId: 'nOsUcHgAtEwAy1234' })).id,
    ).toBe(invoice.id);
    expect(invoice.metadata).toEqual({ legacyInvoice: 'inv1' });
    // Audited once, with what it was for.
    expect((await t.owner().audit.list({ action: 'payment.imported' })).data).toMatchObject([
      {
        targetType: 'payment_invoice',
        targetId: invoice.id,
        targetLabel: 'Folio F-1',
        metadata: { amount: 450_000_00, status: 'paid', reference: 'pms_folio:f1' },
      },
    ]);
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

  it('refuses a mismatched paid time, a taken id, an unknown gateway, and members', async () => {
    // A paid invoice needs its paid time and a cancelled one was never paid. The client's types
    // already refuse both, so the route's own input schema is asked.
    const paidAt = '2026-01-06T04:05:00.000Z';

    expect(ImportedInvoice.safeParse({ ...old(), status: 'paid' }).success).toBe(false);
    expect(ImportedInvoice.safeParse({ ...old(), status: 'paid', paidAt }).success).toBe(true);
    expect(ImportedInvoice.safeParse({ ...old(), status: 'cancelled', paidAt }).success).toBe(
      false,
    );
    await expect(
      t.owner().payments.importInvoice({
        ...old(),
        id: 'oLdMoNgOiNvOiCe01',
        status: 'cancelled',
        dedupeKey: 'legacy:inv7',
      }),
    ).rejects.toMatchObject({ code: 'TAKEN' });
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

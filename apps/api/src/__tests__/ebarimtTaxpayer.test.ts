import { EBARIMT_TAXPAYER_URL } from '@erxes/core-db/enums';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

/** Each eBarimt config looks company buyers up at its own taxpayer address. */
describe('ebarimt taxpayer lookup', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { fake, base, settings } = usePosApi();

  let elsewhere = '';

  beforeAll(async () => {
    await t.owner().integrations.connect({ key: 'test', name: 'Test', keys: {} });
    await saveEbarimt(t.owner(), settings());
    // Its address answers no lookups: it knows no company.
    elsewhere = (
      await t.owner().ebarimt.createConfig({
        ...settings(),
        name: 'Elsewhere',
        taxpayerUrl: `${base()}/posapi`,
      })
    ).id;
  });

  it('asks Erkhet’s bridge unless the config names another address', async () => {
    const { taxpayerUrl: _ours, ...withoutLookup } = settings();
    const bridged = await t.owner().ebarimt.createConfig({ ...withoutLookup, name: 'Bridged' });

    expect(bridged.taxpayerUrl).toBe(EBARIMT_TAXPAYER_URL);
    expect((await t.owner().ebarimt.configs()).data.find((row) => row.isDefault)).toMatchObject({
      taxpayerUrl: `${base()}/tax`,
    });
    await expect(
      t.owner().ebarimt.updateConfig({ ...settings(), id: bridged.id, taxpayerUrl: 'not a url' }),
    ).rejects.toMatchObject({ code: 'INVALID_URL' });
  });

  it('finds a company at the default config’s address, or the named config’s', async () => {
    expect(await t.hr().ebarimt.findCompany({ no: '1234567' })).toEqual({
      tin: '12345678901',
      name: 'Acme LLC',
    });
    await expect(
      t.hr().ebarimt.findCompany({ no: '1234567', ebarimtId: elsewhere }),
    ).rejects.toMatchObject({ status: 404, code: 'COMPANY_NOT_FOUND' });
    await expect(
      t.hr().ebarimt.findCompany({ no: '1234567', ebarimtId: 'no-such-config000' }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('issues a company’s receipt with the name its config’s lookup gives', async () => {
    const invoice = await t.hr().payments.createInvoice({
      amount: 5_000,
      currency: 'MNT',
      description: 'Order',
      referenceType: 'order',
      referenceId: 'b2b',
      taxBuyer: { companyNo: '1234567' },
    });

    await t.owner().payments.payTestInvoice({ id: invoice.id });
    await settle();

    expect(fake.puts.at(-1)).toMatchObject({ type: 'B2B_RECEIPT', customerTin: '12345678901' });
    expect((await t.owner().ebarimt.receipts({ invoiceId: invoice.id })).data).toMatchObject([
      { status: 'success', buyerType: 'B2B_RECEIPT', customerName: 'Acme LLC' },
    ]);
    // Another buyer is checked at the same address first.
    await expect(
      t.hr().ebarimt.setBuyer({ invoiceId: invoice.id, taxBuyer: { companyNo: '7654321' } }),
    ).rejects.toMatchObject({ status: 404, code: 'COMPANY_NOT_FOUND' });
  });
});

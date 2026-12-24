import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { randomToken } from '~/lib/crypto';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { useTwoOrgs } from './support';

/** The eBarimt user's password the fake tax office knows: new each run, never a real one. */
const PASSWORD = randomToken(16);

const readText = async (req: IncomingMessage) => {
  let raw = '';

  for await (const chunk of req) raw += String(chunk);

  return raw;
};

const answer = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const PurchaseAsk = z.object({
  pin: z.string().optional(),
  startDate: z.string(),
  endDate: z.string(),
});

const SalesAsk = z.object({
  year: z.string(),
  month: z.string(),
  day: z.string(),
  status: z.number(),
  startCount: z.number(),
  endCount: z.number(),
});

const purchase = (id: string, date: string, total: number) => ({
  prSid: Number(id),
  prPosRno: `0000057430870002401010000014${id}`,
  name: ' ГУРВАНБУМБА ',
  regNo: '5743087',
  buyerRegNo: '99119911',
  date,
  amountVat: total / 11,
  amountCitytax: 0,
  amountTotal: total,
  amountNet: (total * 10) / 11,
  fromType: 'POS',
  receiptType: 'ТӨЛБӨРИЙН БАРИМТ',
});

const sale = (id: string, date: string, total: number, parent: string | null = null) => ({
  posSid: 101320629,
  posRno: `0379008467880010948800029100116${id}`,
  posRdate: date,
  posRamt: total,
  citytax: 0,
  posVamt: total / 11,
  netAmt: (total * 10) / 11,
  fromType: 'POS',
  csmrRegNo: id === '01' ? 5743087 : null,
  csmrName: id === '01' ? 'ГУРВАНБУМБА' : null,
  csmrType: null,
  posNo: 1001,
  operatorName: 'TEST OPERATOR 1',
  taxType: 'НӨАТ ногдох',
  districtCode: 'Баянгол',
  prBillSid: null,
  prParentRno: parent,
  details: null,
});

/**
 * The tax office's sign-in and eBarimt API on one local server: it knows user `АА10010110` with
 * `PASSWORD` and key `key-1`, answers purchases dated in the range asked and the sales of
 * the day asked. `asks` is what the API was asked.
 */
const useItc = () => {
  const fake = {
    requests: 0,
    asks: [] as { path: string; body: unknown; key: string; token: string }[],
    purchases: [] as ReturnType<typeof purchase>[],
    sales: [] as ReturnType<typeof sale>[],
    /** The sales list's own answer, when it refuses (outside its night hours). */
    salesRefusal: null as string | null,
  };

  const purchases = (res: ServerResponse, body: unknown) => {
    const ask = PurchaseAsk.parse(body);
    // Every bill set: the day's payment receipts come dated the day before (UTC midnight).
    const list = fake.purchases;

    // As the live service answers: one block, not the array its documentation shows.
    return answer(res, 200, {
      msg: 'Амжилттай.',
      status: 200,
      code: null,
      data: {
        startDate: ask.startDate,
        endDate: ask.endDate,
        regNo: '99119911',
        receiptBuyModelList: list,
      },
    });
  };

  const sales = (res: ServerResponse, body: unknown) => {
    const ask = SalesAsk.parse(body);

    if (fake.salesRefusal) {
      return answer(res, 200, { msg: fake.salesRefusal, status: 500, code: null, data: null });
    }

    const day = `${ask.year}-${ask.month.padStart(2, '0')}-${ask.day.padStart(2, '0')}`;
    const list = fake.sales.filter((one) => one.posRdate.startsWith(day));

    return answer(res, 200, {
      msg: 'Амжилттай',
      status: 200,
      code: null,
      data: { list, pageModel: { totalElements: list.length } },
    });
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    fake.requests++;
    const url = new URL(req.url ?? '/', 'http://local');
    const text = await readText(req);

    if (url.pathname === '/auth/protocol/openid-connect/token') {
      const form = new URLSearchParams(text);

      const known =
        form.get('grant_type') === 'password' &&
        form.get('client_id') === 'vatps' &&
        form.get('username') === 'АА10010110' &&
        form.get('password') === PASSWORD;

      return known
        ? answer(res, 200, { access_token: 'token-1', expires_in: 300 })
        : answer(res, 401, { error: 'invalid_grant' });
    }

    const key = String(req.headers['x-api-key'] ?? '');
    const body: unknown = JSON.parse(text || '{}');

    fake.asks.push({ path: url.pathname, body, key, token: req.headers.authorization ?? '' });

    if (key !== 'key-1') return answer(res, 401, { error: 'Unauthorized' });

    if (url.pathname === '/api/api/tpi/receipt/getSaleListERP') return purchases(res, body);

    if (url.pathname === '/api/api/tpi/receipt/getSalesTotalData') return sales(res, body);

    return answer(res, 404, {});
  };

  const server = createServer((req, res) => {
    void handle(req, res);
  });

  let base = '';

  beforeAll(async () => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    const address = server.address();

    base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  });

  afterAll(() => server.close());

  return {
    fake,
    link: () => ({ authUrl: `${base}/auth`, apiUrl: `${base}/api`, username: 'АА10010110' }),
  };
};

/** A config's ITC link: staff link its eBarimt user, a plugin reads a day's purchases and sales. */
describe('ebarimt ITC link', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { settings } = usePosApi();
  const itc = useItc();

  let ebarimtId = '';

  beforeAll(async () => {
    ebarimtId = (await saveEbarimt(t.owner(), settings())).id;
    await t.client(await t.pluginToken()).plugins.registerManifest({
      title: 'HR',
      version: '2',
      scopes: ['payments:read'],
    });
  });

  it('reads nothing until the eBarimt user signs in', async () => {
    expect(await t.owner().ebarimt.itcLink({ ebarimtId })).toBeNull();
    await expect(
      t.hr().ebarimt.itcPurchases({ ebarimtId, day: '2026-01-15' }),
    ).rejects.toMatchObject({ status: 409, code: 'EBARIMT_ITC_NOT_LINKED' });
    await expect(t.owner().ebarimt.saveItcLink({ ebarimtId, ...itc.link() })).rejects.toMatchObject(
      { status: 400, code: 'EBARIMT_SIGN_IN_FAILED' },
    );
    await expect(
      t
        .owner()
        .ebarimt.saveItcLink({ ebarimtId, ...itc.link(), password: 'wrong', apiKey: 'key-1' }),
    ).rejects.toMatchObject({ status: 400, code: 'EBARIMT_SIGN_IN_FAILED' });
    await expect(
      t.owner().ebarimt.saveItcLink({
        ebarimtId,
        ...itc.link(),
        authUrl: 'not a url',
        password: PASSWORD,
        apiKey: 'key-1',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_URL' });
  });

  it('links the user without sending its password or key back', async () => {
    const link = await t.owner().ebarimt.saveItcLink({
      ebarimtId,
      ...itc.link(),
      password: PASSWORD,
      apiKey: 'key-1',
    });

    expect(link).toMatchObject({ settingsId: ebarimtId, username: 'АА10010110', regNo: '' });
    expect(link).not.toHaveProperty('password');
    expect(link).not.toHaveProperty('secretId');
    // Left out, the password and key are the ones kept.
    expect(
      await t.owner().ebarimt.saveItcLink({ ebarimtId, ...itc.link(), regNo: '99119911' }),
    ).toMatchObject({ regNo: '99119911' });
    // A plugin sees which config is linked, and as whom.
    expect(await t.hr().ebarimt.itcLink({ ebarimtId })).toMatchObject({ username: 'АА10010110' });
  });

  it('requires fresh credentials before contacting a changed ITC endpoint', async () => {
    const link = itc.link();
    const ebarimt = t.owner().ebarimt;
    const requests = itc.fake.requests;

    for (const field of ['authUrl', 'apiUrl'] as const) {
      await expect(
        ebarimt.saveItcLink({ ebarimtId, ...link, [field]: `${link[field]}/other` }),
      ).rejects.toMatchObject({ code: 'EBARIMT_SIGN_IN_FAILED' });
    }

    expect(itc.fake.requests).toBe(requests);
  });

  it('reads a day’s purchases, each bill once, a UTC-dated payment receipt on its day', async () => {
    itc.fake.purchases = [
      purchase('11', '2026-01-15 03:34:36', 2775),
      purchase('11', '2026-01-15 03:34:36', 2775),
      purchase('12', '2026-01-14 16:00:00', 1100),
    ];

    const { bills } = await t.hr().ebarimt.itcPurchases({ ebarimtId, day: '2026-01-15' });

    expect(itc.fake.asks.at(-1)).toMatchObject({
      path: '/api/api/tpi/receipt/getSaleListERP',
      body: { pin: '99119911', startDate: '2026-01-15 00:00:00', endDate: '2026-01-15 23:59:59' },
      key: 'key-1',
      token: 'Bearer token-1',
    });
    expect(bills.map((bill) => bill.billId.slice(-2))).toEqual(['11', '12']);
    expect(bills[0]).toEqual({
      billId: '000005743087000240101000001411',
      billDate: '2026-01-14T19:34:36.000Z',
      sellerName: 'ГУРВАНБУМБА',
      sellerRegNo: '5743087',
      buyerRegNo: '99119911',
      totalAmount: 277_500,
      totalVat: 25_227,
      totalCityTax: 0,
      netAmount: 252_273,
      fromType: 'POS',
      receiptType: 'ТӨЛБӨРИЙН БАРИМТ',
    });
    // Dated at 16:00 the day before: midnight in UTC, so the day asked in Mongolia.
    expect(bills[1]?.billDate).toBe('2026-01-14T16:00:00.000Z');
  });

  it('reads a day’s sales of a kind, with a batch bill’s head', async () => {
    itc.fake.sales = [
      sale('01', '2026-01-15 10:00:00', 1100),
      sale('02', '2026-01-15 11:00:00', 550, 'HEAD-1'),
      sale('03', '2026-01-16 09:00:00', 990),
    ];

    const { bills } = await t
      .hr()
      .ebarimt.itcSales({ ebarimtId, day: '2026-01-15', kind: 'batch' });

    expect(itc.fake.asks.at(-1)).toMatchObject({
      path: '/api/api/tpi/receipt/getSalesTotalData',
      body: { year: '2026', month: '1', day: '15', status: 4, startCount: 0 },
    });
    expect(bills).toHaveLength(2);
    expect(bills[0]).toEqual({
      billId: '037900846788001094880002910011601',
      billDate: '2026-01-15T02:00:00.000Z',
      buyerRegNo: '5743087',
      buyerName: 'ГУРВАНБУМБА',
      totalAmount: 110_000,
      totalVat: 10_000,
      totalCityTax: 0,
      netAmount: 100_000,
      fromType: 'POS',
      posNo: '1001',
      operatorName: 'TEST OPERATOR 1',
      taxType: 'НӨАТ ногдох',
      districtCode: 'Баянгол',
      parentBillId: null,
    });
    expect(bills[1]).toMatchObject({ buyerRegNo: '', buyerName: '', parentBillId: 'HEAD-1' });
  });

  it('passes on why eBarimt refused, and a refused key', async () => {
    itc.fake.salesRefusal = 'Зөвхөн 01:00-07:00 цагийн хооронд ашиглана';

    await expect(t.hr().ebarimt.itcSales({ ebarimtId, day: '2026-01-15' })).rejects.toMatchObject({
      status: 503,
      code: 'TAX_OFFICE_UNAVAILABLE',
      message: 'eBarimt answered: Зөвхөн 01:00-07:00 цагийн хооронд ашиглана',
    });
    itc.fake.salesRefusal = null;

    await t.owner().ebarimt.saveItcLink({ ebarimtId, ...itc.link(), apiKey: 'key-2' });
    await expect(
      t.hr().ebarimt.itcPurchases({ ebarimtId, day: '2026-01-15' }),
    ).rejects.toMatchObject({ status: 400, code: 'EBARIMT_SIGN_IN_FAILED' });
    await t.owner().ebarimt.saveItcLink({ ebarimtId, ...itc.link(), apiKey: 'key-1' });
  });

  it('keeps the link from members without the permission and other organisations', async () => {
    await expect(
      t.member().ebarimt.saveItcLink({ ebarimtId, ...itc.link() }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(t.other().ebarimt.itcLink({ ebarimtId })).rejects.toMatchObject({ status: 404 });
    await expect(
      t.other().ebarimt.itcSales({ ebarimtId, day: '2026-01-15' }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('forgets the user', async () => {
    expect(await t.owner().ebarimt.removeItcLink({ ebarimtId })).toEqual({ ok: true });
    expect(await t.owner().ebarimt.itcLink({ ebarimtId })).toBeNull();
    await expect(t.hr().ebarimt.itcSales({ ebarimtId, day: '2026-01-15' })).rejects.toMatchObject({
      status: 409,
      code: 'EBARIMT_ITC_NOT_LINKED',
    });
  });
});

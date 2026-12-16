import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { useTestDatabase } from './db';
import { saveEbarimt, usePosApi } from './posApi';
import { settle } from './settle';
import { useTwoOrgs } from './support';

const readText = async (req: IncomingMessage) => {
  let raw = '';

  for await (const chunk of req) raw += String(chunk);

  return raw;
};

const answer = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const Ask = z.object({ pin: z.string().optional(), startDate: z.string(), endDate: z.string() });

const bill = (id: string, date: string, total: number) => ({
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
  posReceiptsDetailList: [],
});

/**
 * The tax office's sign-in and eBarimt API on one local server: it knows user `АА10010110` with
 * password `Test@123` and key `key-1`, and answers each month with the bills in `bills` whose date
 * falls in it. `asks` is what the API was asked.
 */
const useItc = () => {
  const fake = {
    asks: [] as (z.infer<typeof Ask> & { key: string; token: string })[],
    bills: [] as ReturnType<typeof bill>[],
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const body = await readText(req);

    if (url.pathname === '/auth/protocol/openid-connect/token') {
      const form = new URLSearchParams(body);

      const known =
        form.get('grant_type') === 'password' &&
        form.get('client_id') === 'vatps' &&
        form.get('username') === 'АА10010110' &&
        form.get('password') === 'Test@123';

      return known
        ? answer(res, 200, { access_token: 'token-1', expires_in: 300 })
        : answer(res, 401, { error: 'invalid_grant' });
    }

    if (url.pathname === '/api/api/tpi/receipt/getSaleListERP') {
      const ask = Ask.parse(JSON.parse(body));
      const key = String(req.headers['x-api-key'] ?? '');

      fake.asks.push({ ...ask, key, token: req.headers.authorization ?? '' });

      if (key !== 'key-1') return answer(res, 401, { error: 'Unauthorized' });

      const list = fake.bills.filter((one) => one.date >= ask.startDate && one.date <= ask.endDate);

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
    }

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

/** A config's purchases: link its eBarimt user, fetch a range of days, list what came. */
describe('ebarimt purchases', { timeout: 240_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const { settings } = usePosApi();
  const itc = useItc();

  let ebarimtId = '';

  beforeAll(async () => {
    ebarimtId = (await saveEbarimt(t.owner(), settings())).id;
  });

  it('fetches nothing until the eBarimt user signs in', async () => {
    expect(await t.owner().ebarimt.purchaseLink({ ebarimtId })).toBeNull();
    await expect(
      t.owner().ebarimt.fetchPurchases({ ebarimtId, from: '2026-01-01', to: '2026-01-31' }),
    ).rejects.toMatchObject({ status: 409, code: 'EBARIMT_PURCHASES_NOT_LINKED' });
    await expect(
      t.owner().ebarimt.savePurchaseLink({ ebarimtId, ...itc.link() }),
    ).rejects.toMatchObject({ status: 400, code: 'EBARIMT_SIGN_IN_FAILED' });
    await expect(
      t.owner().ebarimt.savePurchaseLink({
        ebarimtId,
        ...itc.link(),
        password: 'wrong',
        apiKey: 'key-1',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'EBARIMT_SIGN_IN_FAILED' });
    await expect(
      t.owner().ebarimt.savePurchaseLink({
        ebarimtId,
        ...itc.link(),
        authUrl: 'not a url',
        password: 'Test@123',
        apiKey: 'key-1',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_URL' });
  });

  it('links the user without sending its password or key back', async () => {
    const link = await t.owner().ebarimt.savePurchaseLink({
      ebarimtId,
      ...itc.link(),
      password: 'Test@123',
      apiKey: 'key-1',
    });

    expect(link).toMatchObject({
      settingsId: ebarimtId,
      username: 'АА10010110',
      regNo: '',
      fetchStatus: null,
    });
    expect(link).not.toHaveProperty('password');
    expect(link).not.toHaveProperty('secretId');
    // Left out, the password and key are the ones kept.
    expect(
      await t.owner().ebarimt.savePurchaseLink({ ebarimtId, ...itc.link(), regNo: '99119911' }),
    ).toMatchObject({ regNo: '99119911' });
  });

  it('fetches a range month by month, each bill once, and updates it on the next fetch', async () => {
    itc.fake.bills = [
      bill('11', '2026-01-15 03:34:36', 2775),
      bill('11', '2026-01-15 03:34:36', 2775),
      bill('12', '2026-01-31 23:30:00', 1100),
      bill('13', '2026-02-01 00:10:00', 550),
      bill('14', '2026-03-01 08:00:00', 990),
    ];

    expect(
      await t.owner().ebarimt.fetchPurchases({ ebarimtId, from: '2026-01-10', to: '2026-02-20' }),
    ).toMatchObject({ fetchStatus: 'running', fetchFrom: '2026-01-10', fetchTo: '2026-02-20' });
    await settle();

    expect(itc.fake.asks.map(({ startDate, endDate }) => [startDate, endDate])).toEqual([
      ['2026-01-10 00:00:00', '2026-01-31 23:59:59'],
      ['2026-02-01 00:00:00', '2026-02-20 23:59:59'],
    ]);
    expect(itc.fake.asks[0]).toMatchObject({
      pin: '99119911',
      key: 'key-1',
      token: 'Bearer token-1',
    });
    expect(await t.owner().ebarimt.purchaseLink({ ebarimtId })).toMatchObject({
      fetchStatus: 'done',
      fetchCount: 3,
      fetchError: null,
    });

    const page = await t.owner().ebarimt.purchases({ ebarimtId });

    expect(page.data.map((row) => row.billId.slice(-2))).toEqual(['13', '12', '11']);
    expect(page.data[2]).toMatchObject({
      billDate: '2026-01-14T19:34:36.000Z',
      sellerName: 'ГУРВАНБУМБА',
      sellerRegNo: '5743087',
      buyerRegNo: '99119911',
      totalAmount: 277_500,
      totalVat: 25_227,
      netAmount: 252_273,
      receiptType: 'ТӨЛБӨРИЙН БАРИМТ',
    });

    itc.fake.bills = [bill('11', '2026-01-15 03:34:36', 3300)];
    await t.owner().ebarimt.fetchPurchases({ ebarimtId, from: '2026-01-15', to: '2026-01-15' });
    await settle();

    const again = await t.owner().ebarimt.purchases({ ebarimtId, search: '5743087' });

    expect(again.totalCount).toBe(3);
    expect(again.data.find((row) => row.billId.endsWith('11'))).toMatchObject({
      totalAmount: 330_000,
    });
  });

  it('lists by the days and the seller', async () => {
    const days = await t
      .owner()
      .ebarimt.purchases({ ebarimtId, from: '2026-02-01', to: '2026-02-28' });

    expect(days.data.map((row) => row.billId.slice(-2))).toEqual(['13']);
    expect((await t.owner().ebarimt.purchases({ ebarimtId, search: 'БУМБА' })).totalCount).toBe(3);
    expect((await t.owner().ebarimt.purchases({ ebarimtId, search: 'nobody' })).data).toEqual([]);
    await expect(
      t.owner().ebarimt.fetchPurchases({ ebarimtId, from: '2026-02-01', to: '2026-01-01' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('keeps why a fetch stopped on the link', async () => {
    await t.owner().ebarimt.savePurchaseLink({ ebarimtId, ...itc.link(), apiKey: 'key-2' });
    await t.owner().ebarimt.fetchPurchases({ ebarimtId, from: '2026-01-01', to: '2026-01-31' });
    await settle();

    expect(await t.owner().ebarimt.purchaseLink({ ebarimtId })).toMatchObject({
      fetchStatus: 'failed',
      fetchError: 'The tax office refused the API key',
    });
  });

  it('keeps the purchases from members without the permission and other organisations', async () => {
    await expect(
      t.member().ebarimt.savePurchaseLink({ ebarimtId, ...itc.link() }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(t.other().ebarimt.purchaseLink({ ebarimtId })).rejects.toMatchObject({
      status: 404,
    });
    await expect(t.other().ebarimt.purchases({ ebarimtId })).rejects.toMatchObject({ status: 404 });
  });

  it('forgets the user and keeps what it fetched', async () => {
    expect(await t.owner().ebarimt.removePurchaseLink({ ebarimtId })).toEqual({ ok: true });
    expect(await t.owner().ebarimt.purchaseLink({ ebarimtId })).toBeNull();
    expect((await t.owner().ebarimt.purchases({ ebarimtId })).totalCount).toBe(3);
  });
});

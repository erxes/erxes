import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterAll, beforeAll, beforeEach } from 'vite-plus/test';
import { z } from 'zod';

const Body = z.record(z.string(), z.unknown());

const readBody = async (req: IncomingMessage) => {
  let raw = '';

  for await (const chunk of req) raw += String(chunk);

  return raw ? Body.parse(JSON.parse(raw)) : {};
};

const answer = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

/** The next page as OData gives it: the same query, further on. */
const nextLink = (url: URL, origin: string, skip: number) => {
  const next = new URL(`${url.pathname}${url.search}`, origin);

  next.searchParams.set('$skip', String(skip));

  return next.toString();
};

const BASIC = `Basic ${Buffer.from('erxes:secret').toString('base64')}`;

/**
 * A Microsoft Dynamics on a local server: `orders` and `lines` are what it was
 * sent, `refuseLines` makes it refuse sales lines with that message.
 */
export const useDynamics = () => {
  const fake = {
    orders: [] as Record<string, unknown>[],
    lines: [] as Record<string, unknown>[],
    refuseLines: null as string | null,
    /** Its items, two to a page; `filters` is each `$filter` it was asked for. */
    items: [] as Record<string, unknown>[],
    filters: [] as (string | null)[],
    /** Its item categories, and its sales prices with each `$filter` they were asked with. */
    categories: [] as Record<string, unknown>[],
    prices: [] as Record<string, unknown>[],
    priceFilters: [] as (string | null)[],
    /** Its customers. */
    customers: [] as Record<string, unknown>[],
    /** Its items' next page goes to this origin instead of its own. */
    nextOrigin: null as string | null,
    /** Its items never end: every page has a next one. */
    endless: false,
    /** It takes a sales order, then drops the connection before answering. */
    dropOrders: false,
    /** The `Host` of each request it got. */
    hosts: [] as (string | undefined)[],
  };

  let base = '';

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    if (req.headers.authorization !== BASIC) {
      return answer(res, 401, {
        error: { code: 'Unauthorized', message: 'Wrong user or password' },
      });
    }

    fake.hosts.push(req.headers.host);

    const url = new URL(req.url ?? '/', 'http://local');

    if (url.pathname === '/SalesOrder' && req.method === 'GET')
      return answer(res, 200, { value: [] });

    if (url.pathname === '/Item' && req.method === 'GET') {
      const skip = Number(url.searchParams.get('$skip') ?? 0);
      const filter = url.searchParams.get('$filter');

      // The filter the tests use, done as Business Central does it.
      const items =
        filter === 'Blocked ne true'
          ? fake.items.filter((item) => item.Blocked !== true)
          : fake.items;

      fake.filters.push(filter);

      return answer(res, 200, {
        value: items.slice(skip, skip + 2),
        ...((fake.endless || skip + 2 < items.length) && {
          '@odata.nextLink': nextLink(url, fake.nextOrigin ?? base, fake.endless ? 0 : skip + 2),
        }),
      });
    }

    if (url.pathname === '/ItemCategory' && req.method === 'GET') {
      return answer(res, 200, { value: fake.categories });
    }

    if (url.pathname === '/Customer' && req.method === 'GET') {
      return answer(res, 200, { value: fake.customers });
    }

    if (url.pathname === '/SalesPrice' && req.method === 'GET') {
      fake.priceFilters.push(url.searchParams.get('$filter'));

      return answer(res, 200, { value: fake.prices });
    }

    if (url.pathname === '/SalesOrder' && req.method === 'POST') {
      fake.orders.push(await readBody(req));

      if (fake.dropOrders) return req.socket.destroy();

      return answer(res, 201, { No: `SO${fake.orders.length}` });
    }

    if (url.pathname === '/SalesLine' && req.method === 'POST') {
      const line = await readBody(req);

      if (fake.refuseLines) {
        return answer(res, 400, { error: { code: 'Internal', message: fake.refuseLines } });
      }

      fake.lines.push(line);

      return answer(res, 201, { ...line, Line_No: fake.lines.length * 10_000 });
    }

    return answer(res, 404, {});
  };

  const server = createServer((req, res) => {
    void handle(req, res);
  });

  beforeAll(async () => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    const address = server.address();

    base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  });

  afterAll(() => server.close());

  beforeEach(() => {
    fake.orders.length = 0;
    fake.lines.length = 0;
    fake.refuseLines = null;
    fake.items.length = 0;
    fake.filters.length = 0;
    fake.categories.length = 0;
    fake.prices.length = 0;
    fake.priceFilters.length = 0;
    fake.customers.length = 0;
    fake.nextOrigin = null;
    fake.endless = false;
    fake.dropOrders = false;
    fake.hosts.length = 0;
  });

  return {
    fake,
    /** The fake's address by another name: another origin, the same server. */
    otherOrigin: () => base.replace('127.0.0.1', 'localhost'),
    keys: (password = 'secret') => ({
      salesApi: `${base}/SalesOrder`,
      salesLineApi: `${base}/SalesLine`,
      username: 'erxes',
      password,
      customerNo: 'CUST-POS',
      locationCode: 'MAIN',
      syncType: 'POS',
      itemApi: `${base}/Item`,
      itemFilter: 'Blocked ne true',
      itemCategoryApi: `${base}/ItemCategory`,
      priceApi: `${base}/SalesPrice`,
      pricePriority: 'ONLINE, RETAIL',
      customerApi: `${base}/Customer`,
    }),
  };
};

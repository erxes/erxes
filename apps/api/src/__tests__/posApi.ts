import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';
import { afterAll, beforeAll } from 'vite-plus/test';
import type { CoreClient } from './support';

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

/**
 * A merchant's PosAPI and the tax office's lookup on one local server, for
 * the file's tests: `fake` is what PosAPI received (`refuse` makes it
 * refuse receipts; `lose` makes it issue the bill and then never answer,
 * cut the connection, answer something unreadable, answer as a gateway in front of it that
 * gave up, or answer SUCCESS naming no bill; `status` answers an issued bill with another HTTP status; `holdPuts` and `holdDeletes`
 * keep the answer to a receipt or a return waiting; `lookupsBeforeHold` and `hold`
 * keep company lookups waiting),
 * `settings()` eBarimt settings that point at it.
 * The tax office knows one company, registration 1234567.
 */
export const usePosApi = () => {
  const fake = {
    puts: [] as Record<string, unknown>[],
    deletes: [] as Record<string, unknown>[],
    refuse: null as string | null,
    lose: null as 'silent' | 'cut' | 'garbled' | 'gateway' | 'nameless' | null,
    bills: 0,
    // The connections receipts came on.
    putSockets: new Set<unknown>(),
    // Company lookups answered at once; the ones after wait for `hold`.
    lookupsBeforeHold: Infinity,
    hold: Promise.resolve(),
    holdPuts: Promise.resolve(),
    holdDeletes: Promise.resolve(),
    status: 200,
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://local');

    if (url.pathname === '/posapi/rest/info')
      return answer(res, 200, { version: '3.0', merchants: [] });

    if (url.pathname === '/posapi/rest/receipt' && req.method === 'POST') {
      fake.putSockets.add(req.socket);
      fake.puts.push(await readBody(req));

      if (fake.refuse) return answer(res, 200, { status: 'ERROR', message: fake.refuse });

      fake.bills += 1;
      await fake.holdPuts;

      // The bill is issued, but its answer is lost.
      if (fake.lose === 'silent') return;

      if (fake.lose === 'cut') return req.socket.destroy();

      if (fake.lose === 'garbled') {
        res.writeHead(502, { 'Content-Type': 'text/html' });

        return res.end('<html>Bad gateway</html>');
      }

      if (fake.lose === 'gateway') {
        return answer(res, 502, { status: 'ERROR', message: 'Upstream timed out' });
      }

      if (fake.lose === 'nameless') return answer(res, fake.status, { status: 'SUCCESS' });

      return answer(res, fake.status, {
        status: 'SUCCESS',
        id: `BILL${fake.bills}`,
        date: '2026-11-17 10:00:00',
        lottery: `LT${fake.bills}`,
        qrData: `QR${fake.bills}`,
      });
    }

    if (url.pathname === '/posapi/rest/receipt' && req.method === 'DELETE') {
      fake.deletes.push(await readBody(req));
      await fake.holdDeletes;

      return answer(res, 200, {});
    }

    if (url.pathname === '/tax/getTinInfo') {
      fake.lookupsBeforeHold -= 1;

      if (fake.lookupsBeforeHold < 0) await fake.hold;

      return url.searchParams.get('regNo') === '1234567'
        ? answer(res, 200, { status: 200, data: 12345678901 })
        : answer(res, 200, { status: 500, data: null });
    }

    if (url.pathname === '/tax/getInfo')
      return answer(res, 200, { status: 200, data: { name: 'Acme LLC' } });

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
    base: () => base,
    settings: () => ({
      name: 'Main shop',
      posApiUrl: `${base}/posapi`,
      taxpayerUrl: `${base}/tax`,
      companyName: 'Acme Shop',
      merchantTin: '37900846788',
      districtCode: '3505',
      posNo: '10001',
      hasVat: true,
      hasCityTax: false,
    }),
  };
};

type ConfigInput = Parameters<CoreClient['ebarimt']['createConfig']>[0];

/** Sets the organisation's default eBarimt config up, or changes it, as staff do on its page. */
export const saveEbarimt = async (client: CoreClient, input: ConfigInput) => {
  const current = (await client.ebarimt.configs()).data.find((row) => row.isDefault);

  return current
    ? client.ebarimt.updateConfig({ ...input, id: current.id })
    : client.ebarimt.createConfig(input);
};

import { once } from 'node:events';
import {
  createServer,
  type IncomingMessage,
  type RequestOptions,
  type Server,
  type ServerResponse,
} from 'node:http';
import type * as https from 'node:https';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

vi.mock('node:https', async (load) => {
  const { request } = await import('node:http');

  return {
    ...(await load<typeof https>()),
    request: (url: URL, options: RequestOptions, callback: (reply: IncomingMessage) => void) => {
      const local = new URL(url);
      local.protocol = 'http:';

      return request(local, options, callback);
    },
  };
});

describe('HiPay refunds through guarded fetch', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const refunds: ServerResponse[] = [];
  let gateway: Server;
  let apiUrl: string;

  beforeAll(async () => {
    gateway = createServer((req, res) => {
      req.resume();
      res.setHeader('Content-Type', 'application/json');

      if (req.url === '/payment/cancel' && req.method === 'POST') {
        refunds.push(res);
      } else if (req.url === '/checkout' && req.method === 'POST') {
        res.end(JSON.stringify({ description: 'SUCCESS', checkoutId: 'checkout-1' }));
      } else if (req.url?.startsWith('/checkout/get/checkout-1?')) {
        res.end(JSON.stringify({ status: 'paid', amount: 1500, paymentId: 'payment-1' }));
      } else {
        res.end('{}');
      }
    }).listen(0, '127.0.0.1');

    await once(gateway, 'listening');
    const address = gateway.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    apiUrl = `https://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    gateway.closeAllConnections();
    await new Promise<void>((resolve) => gateway.close(() => resolve()));
  });

  it('books the refund after the gateway replies and prevents a concurrent refund', async () => {
    const owner = t.owner();

    const connection = await owner.integrations.connect({
      key: 'hipay',
      name: 'HiPay',
      keys: { entityId: 'merchant', clientSecret: 'test-secret', apiUrl },
    });

    const { id } = await owner.payments.createInvoice({
      gatewayId: connection.id,
      amount: 150_000,
      currency: 'MNT',
      description: 'Order 1',
      referenceType: 'order',
      referenceId: 'order-1',
    });

    expect((await owner.payments.getInvoice({ id })).status).toBe('paid');

    const input = { id, reason: 'Order returned', dedupeKey: 'return-1' };
    const refunding = owner.payments.refund(input);

    await vi.waitFor(() => expect(refunds).toHaveLength(1));
    await expect(
      owner.payments.refund({ ...input, manual: true, dedupeKey: 'return-2' }),
    ).rejects.toMatchObject({ code: 'NOT_REFUNDABLE' });
    refunds[0]?.end(JSON.stringify({ description: 'SUCCESS', correction_paymentId: 'refund-1' }));

    const result = await refunding;
    expect(result).toMatchObject({
      refund: { status: 'succeeded', method: 'gateway' },
      invoice: { status: 'refunded', refundedAmount: 150_000 },
    });
    expect((await owner.payments.refund(input)).refund.id).toBe(result.refund.id);
    expect(refunds).toHaveLength(1);
  });
});

import { describe, expect, it } from 'vite-plus/test';
import { gatewayHttp } from '../integrations/http';

describe('gateway HTTP', () => {
  it('returns successful response bodies', async () => {
    const send = gatewayHttp('Bank', 'https://bank.test', {
      fetch: async () => new Response('{"ok":true}'),
    });

    await expect(send('/status')).resolves.toBe('{"ok":true}');
  });

  it.each(['remote error details', ''])('reports status without the error body', async (body) => {
    const send = gatewayHttp('Bank', 'https://bank.test', {
      fetch: async () => new Response(body, { status: 403 }),
      hideErrorBody: true,
    });

    await expect(send('/status?token=example')).rejects.toMatchObject({
      status: 403,
      message: 'Bank /status answered 403',
    });
  });
});

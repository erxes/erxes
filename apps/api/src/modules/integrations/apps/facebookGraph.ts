import { z } from 'zod';
import { type AppClient, GatewayError, gatewayHttp, parse } from '@erxes/plugin-sdk/integrations';

const NAME = 'Facebook';

export const GRAPH_VERSION = 'v23.0';

const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

const TOKEN_REFUSED = 190;

const Failure = z.object({
  error: z.object({ message: z.string(), code: z.number().optional() }),
});

const refusal = (status: number, body: unknown) => {
  const failure = Failure.safeParse(body);

  if (!failure.success) return `Facebook answered ${status}`;

  return failure.data.error.code === TOKEN_REFUSED
    ? 'Facebook turned down the sign-in: connect Facebook again'
    : `Facebook: ${failure.data.error.message}`;
};

const graphFetch = async (input: string | URL | Request, init?: RequestInit) => {
  const response = await globalThis.fetch(input, init);

  if (response.ok) return response;

  throw new GatewayError(
    refusal(response.status, await response.json().catch(() => null)),
    response.status,
  );
};

interface Call {
  token?: string;
  form?: Record<string, string>;
}

const graph = async <T>(path: string, schema: z.ZodType<T>, call: Call) => {
  const headers = new Headers(call.token ? { Authorization: `Bearer ${call.token}` } : {});

  if (call.form) headers.set('Content-Type', 'application/x-www-form-urlencoded');

  const text = await gatewayHttp(NAME, GRAPH, { fetch: graphFetch })(path, {
    method: call.form ? 'POST' : 'GET',
    headers,
    body: call.form ? new URLSearchParams(call.form).toString() : undefined,
  });

  return parse(NAME, schema, text, `an unreadable ${path.split('?')[0]} answer`);
};

const Person = z.object({ id: z.string().min(1), name: z.string().min(1) });

export const accountOf = async (accessToken: string) =>
  graph('/me?fields=id,name', Person, { token: accessToken });

const Lasting = z.object({
  access_token: z.string().min(1),
  expires_in: z.coerce.number().positive().optional(),
});

export const longLivedToken = async (input: { accessToken: string } & AppClient) => {
  const lasting = await graph('/oauth/access_token', Lasting, {
    form: {
      grant_type: 'fb_exchange_token',
      client_id: input.clientId,
      client_secret: input.clientSecret,
      fb_exchange_token: input.accessToken,
    },
  });

  return { accessToken: lasting.access_token, expiresIn: lasting.expires_in };
};

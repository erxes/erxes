import { z } from 'zod';
import { config } from '~/config';
import { fetchOutbound } from '~/lib/outbound';
import { logger } from '~/logger';
import { jsonOf } from '~/modules/apiTools/results';
import type { VaultConnection } from './credentials';
import { McpReachError } from './remote';

const log = logger.child({ component: 'mcp-apps' });

const MAX_BYTES = 5_000_000;

/** The app service refused with `status`, or did not answer (null). Its message is safe to show. */
export class VaultError extends McpReachError {
  constructor(readonly status: number | null) {
    super(status ? `the app service answered ${status}` : 'the app service did not answer');
  }

  /** Whether it turned down what it was sent, rather than being busy or out of order. */
  get isRefusal() {
    return this.status !== null && this.status >= 400 && this.status < 500 && this.status !== 429;
  }
}

export const vaultOn = () => config.integrations.one.apiKey !== null;

interface VaultRequest {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Sends erxes's account key. */
  keyed?: boolean;
}

/** The part of a path a log may show: a query can hold a connection's key. */
const shown = (path: string) => path.split('?')[0];

export const sendVault = async (path: string, request: VaultRequest) => {
  const { method = 'GET', body, timeoutMs = 15_000, keyed = false } = request;
  const { apiUrl, apiKey } = config.integrations.one;

  const headers = new Headers({
    accept: 'application/json',
    'content-type': 'application/json',
    ...request.headers,
  });

  if (keyed) {
    if (!apiKey) throw new VaultError(null);

    headers.set('x-one-secret', apiKey);
  }

  try {
    const response = await fetchOutbound({ timeoutMs, maxBytes: MAX_BYTES })(
      `${apiUrl}/v1/${path}`,
      // Following a redirect would hand the keys to wherever it points.
      { method, headers, body, redirect: 'manual' },
    );

    return { status: response.status, ok: response.ok, text: await response.text() };
  } catch (err) {
    log.warn({ err, method, path: shown(path) }, 'the app service did not answer');

    throw new VaultError(null);
  }
};

/** What names a refusal to the app service's support, without the words that may repeat a secret. */
const Refusal = z.object({
  correlationId: z.string().optional(),
  type: z.string().optional(),
});

export const askVault = async <T>(
  schema: z.ZodType<T>,
  path: string,
  request: VaultRequest = {},
) => {
  const { status, ok, text } = await sendVault(path, request);
  const answer = jsonOf(text);
  const parsed = ok ? schema.safeParse(answer) : null;

  if (parsed?.success) return parsed.data;

  // An answer that is no refusal can hold a connection's key: only what is wrong with it is logged.
  const reason = parsed ? { err: parsed.error } : { refusal: Refusal.safeParse(answer).data };

  log.warn({ path: shown(path), status, ...reason }, 'the app service gave no usable answer');

  throw new VaultError(status);
};

/** Who an app is connected for, in the app service's words. */
export interface VaultIdentity {
  identity: string;
  identityType: 'organization' | 'user';
}

const Dashboard = z.object({
  rows: z.array(z.unknown()),
  pages: z.number().int().optional(),
  requestId: z.string(),
});

/** A page of the apps erxes's account can connect, with an id that opens one connection. */
export const vaultDashboard = (who: VaultIdentity, page: number, limit: number) =>
  askVault(Dashboard, `authkit/dashboard?limit=${limit}&page=${page}`, {
    method: 'POST',
    body: JSON.stringify(who),
    keyed: true,
  });

const Connections = z.object({
  rows: z.array(z.object({ key: z.string(), active: z.boolean().optional() })),
});

/** Whether the app service still holds an app's sign-in. */
export const connectionHeld = async ({ vaultConnectionKey: key }: VaultConnection) => {
  const query = new URLSearchParams({ key }).toString();
  const { rows } = await askVault(Connections, `vault/connections?${query}`, { keyed: true });
  const own = rows.find((row) => row.key === key);

  // Other connections alone mean it did not look for this one: that doesn't say it is gone.
  if (!own && rows.length) throw new VaultError(null);

  return own !== undefined && own.active !== false;
};

/** Ends a sign-in at the app service. One it can't end now is only logged: erxes no longer uses it. */
export const forgetConnection = async ({ vaultConnectionId: id }: VaultConnection) => {
  const path = `vault/connections/${encodeURIComponent(id)}`;

  try {
    const { ok, status } = await sendVault(path, {
      method: 'DELETE',
      timeoutMs: 10_000,
      keyed: true,
    });

    if (!ok && status !== 404) throw new VaultError(status);
  } catch (err) {
    log.error({ err, vaultConnectionId: id }, 'an app sign-in was not deleted');
  }
};

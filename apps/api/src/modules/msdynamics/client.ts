import { httpUrl } from '@erxes/core-contract';
import { field, secret } from '@erxes/plugin-sdk/integrations';
import { z } from 'zod';
import { requestOutbound } from '~/lib/outbound';

/**
 * A Microsoft Dynamics (Business Central) connection: the OData pages its sales
 * orders and their lines are made on, the web service user, and what every
 * order is made with. `customerNo` is the customer orders go to.
 */
export const msdKeys = z.object({
  salesApi: field('Sales orders address', httpUrl(500)),
  salesLineApi: field('Sales lines address', httpUrl(500)),
  username: field('Username'),
  password: secret('Password'),
  customerNo: field('Customer No'),
  locationCode: field('Location code'),
  responsibilityCenter: field('Responsibility center').optional(),
  paymentMethodCode: field('Payment method code').optional(),
  paymentTermsCode: field('Payment terms code').optional(),
  customerPriceGroup: field('Customer price group').optional(),
  vatBusPostingGroup: field('VAT business posting group').optional(),
  dealTypeCode: field('Deal type code').optional(),
  billType: field('Bill type').optional(),
  syncType: field('Sync type').optional(),
  /** The items page products are read from; none: products aren't synced. */
  itemApi: field('Items address', httpUrl(500)).optional(),
  /** OData `$filter` for the items to sync, such as `Blocked ne true`. */
  itemFilter: field('Items filter', z.string().trim().min(1).max(500)).optional(),
  /** The item categories page; product categories follow it, by code. */
  itemCategoryApi: field('Item categories address', httpUrl(500)).optional(),
  /** The sales prices page; products' prices follow it instead of the items' unit price. */
  priceApi: field('Sales prices address', httpUrl(500)).optional(),
  /** The customers page; customers and companies follow it, by code. */
  customerApi: field('Customers address', httpUrl(500)).optional(),
  /** The sales codes prices are taken from, first first, comma-separated, such as `ONLINE, RETAIL`. */
  pricePriority: field('Price priority', z.string().trim().min(1).max(500)).optional(),
});

export type MsdKeys = z.output<typeof msdKeys>;

/** Microsoft Dynamics answered, and not with a 2xx: what it said is the error. */
export class MsdRefused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const ErrorAnswer = z.object({ error: z.object({ message: z.string() }) });

/** OData's error message, else the start of the body. */
const messageOf = (status: number, text: string) => {
  try {
    return ErrorAnswer.parse(JSON.parse(text)).error.message;
  } catch {
    return `answered ${status}: ${text.slice(0, 300)}`;
  }
};

export interface MsdClient {
  keys: MsdKeys;
  /** Sends one OData request and gives the answer's JSON; throws MsdRefused on anything but a 2xx. */
  call(url: string, method: 'GET' | 'POST', body?: unknown): Promise<unknown>;
}

/** Calls out: never inside a database scope. */
export const msdClient = (keys: MsdKeys): MsdClient => ({
  keys,
  async call(url, method, body) {
    const answer = await requestOutbound(url, {
      method,
      body: body === undefined ? '' : JSON.stringify(body),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from(`${keys.username}:${keys.password}`).toString('base64')}`,
      },
      timeoutMs: 60_000,
      // A page of items is the largest answer.
      maxBytes: 20_000_000,
      overflow: 'fail',
    });

    const text = answer.body.toString('utf8');

    if (answer.status < 200 || answer.status >= 300) {
      throw new MsdRefused(answer.status, messageOf(answer.status, text));
    }

    const parsed: unknown = text ? JSON.parse(text) : {};

    return parsed;
  },
});

/** Network errors raised before a request can reach the server. */
const UNSENT_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);

const codeOf = (error: unknown) =>
  error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : '';

/**
 * True when a failed call certainly did nothing there: Microsoft Dynamics
 * answered with a refusal, or the request never reached it (no connection, no
 * address, a bad certificate). A timeout or a lost answer is not: the request
 * may have been done.
 */
export const nothingDone = (error: unknown) => {
  const code = codeOf(error);

  return (
    error instanceof MsdRefused ||
    UNSENT_CODES.has(code) ||
    code.startsWith('CERT_') ||
    code.startsWith('ERR_TLS_') ||
    code.includes('CERT')
  );
};

/** Reads one sales order: the address and the user work. */
export const verifyMsd = async (client: MsdClient) => {
  const url = new URL(client.keys.salesApi);

  url.searchParams.set('$top', '1');

  await client.call(url.toString(), 'GET');
};

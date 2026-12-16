import { z } from 'zod';
import { fail } from '~/http/errors';
import { OutboundError, requestOutbound } from '~/lib/outbound';

// The tax office's eBarimt API for a company's own data (ITC's developer portal, "Цахим
// төлбөрийн баримт API холболт"): sign in at its Keycloak realm as the company's eBarimt user,
// then call the API with that token and the API key the tax office issued. Every call goes
// through `requestOutbound`, outside any transaction.

/** The client ITC's sign-in knows the api.ebarimt.mn services by. */
const CLIENT_ID = 'vatps';

/** A month of a busy company's bills; more is refused, not cut. */
const MAX_BYTES = 32 * 1024 * 1024;

const Token = z.object({ access_token: z.string().min(1) });

const trim = (url: string) => url.replace(/\/+$/, '');

/** 503 TAX_OFFICE_UNAVAILABLE, with why when the call itself says (a timeout, an answer too big). */
const unreachable = (what: string, error?: unknown) =>
  fail(
    'TAX_OFFICE_UNAVAILABLE',
    error instanceof OutboundError
      ? `The tax office's ${what} failed: ${error.message}`
      : `The tax office's ${what} could not be reached. Try again shortly.`,
  );

/**
 * A token for the eBarimt user. 400 EBARIMT_SIGN_IN_FAILED when the user or password is wrong,
 * 503 TAX_OFFICE_UNAVAILABLE otherwise.
 */
export const signIn = async (authUrl: string, username: string, password: string) => {
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: CLIENT_ID,
    username,
    password,
  });

  const answer = await requestOutbound(`${trim(authUrl)}/protocol/openid-connect/token`, {
    method: 'POST',
    body: body.toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    timeoutMs: 20_000,
    maxBytes: 64 * 1024,
  }).catch((error: unknown) => {
    throw unreachable('sign-in', error);
  });

  if (answer.status === 400 || answer.status === 401) {
    throw fail('EBARIMT_SIGN_IN_FAILED', 'The tax office refused the eBarimt user or its password');
  }

  const token = Token.safeParse(parseJson(answer.body.toString('utf8')));

  if (answer.status !== 200 || !token.success) throw unreachable('sign-in');

  return token.data.access_token;
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** `yyyy-MM-dd HH:mm:ss`, Mongolia's time, as eBarimt writes dates. */
const PortalTime = z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);

const amount = z.number().nullish();

const Bill = z.object({
  prPosRno: z.string().min(1),
  name: z.string().nullish(),
  regNo: z.string().nullish(),
  buyerRegNo: z.string().nullish(),
  date: PortalTime,
  amountVat: amount,
  amountCitytax: amount,
  amountTotal: amount,
  amountNet: amount,
  fromType: z.string().nullish(),
  receiptType: z.string().nullish(),
});

export type PortalPurchase = z.infer<typeof Bill>;

/** A company's bills: one block, or (as the portal's example has it) one per company asked. */
const Block = z.object({ receiptBuyModelList: z.array(Bill).nullish() });

const Answer = z.object({
  status: z.number(),
  msg: z.string().nullish(),
  data: z.union([Block, z.array(Block)]).nullish(),
});

export interface PurchaseAsk {
  apiUrl: string;
  token: string;
  apiKey: string;
  /** The company's registration number; empty: the one the user signs in for. */
  regNo: string;
  /** `yyyy-MM-dd HH:mm:ss`, in Mongolia's time. */
  startDate: string;
  endDate: string;
}

/**
 * The bills issued to the company from `startDate` to `endDate` (`getSaleListERP`). 400
 * EBARIMT_SIGN_IN_FAILED when the key or token is refused, 503 TAX_OFFICE_UNAVAILABLE when it
 * can't be reached or answers an error.
 */
export const purchaseList = async (ask: PurchaseAsk) => {
  const body = JSON.stringify({
    ...(ask.regNo && { pin: ask.regNo }),
    startDate: ask.startDate,
    endDate: ask.endDate,
  });

  const answer = await requestOutbound(`${trim(ask.apiUrl)}/api/tpi/receipt/getSaleListERP`, {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${ask.token}`,
      'X-API-KEY': ask.apiKey,
    },
    timeoutMs: 180_000,
    maxBytes: MAX_BYTES,
    overflow: 'fail',
  }).catch((error: unknown) => {
    throw unreachable('eBarimt API', error);
  });

  if (answer.status === 401 || answer.status === 403) {
    throw fail('EBARIMT_SIGN_IN_FAILED', 'The tax office refused the API key');
  }

  const parsed = Answer.safeParse(parseJson(answer.body.toString('utf8')));

  if (!parsed.success) throw unreachable('eBarimt API');

  // It answers HTTP 200 with its own status: 500 and why (a user without the right, a bad date).
  if (answer.status !== 200 || parsed.data.status !== 200) {
    throw fail(
      'TAX_OFFICE_UNAVAILABLE',
      `eBarimt answered: ${parsed.data.msg?.trim() || `status ${parsed.data.status}`}`,
    );
  }

  const { data } = parsed.data;
  const blocks = Array.isArray(data) ? data : data ? [data] : [];

  return blocks.flatMap((block) => block.receiptBuyModelList ?? []);
};

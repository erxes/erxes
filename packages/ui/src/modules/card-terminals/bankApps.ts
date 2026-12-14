import { z } from 'zod';
import { jsonOf } from '../../utils/json';

// Each bank's app runs on the till's computer and drives its card terminal; the till's page calls
// it on localhost (decision 56). What each app takes and answers is ported from old erxes POS
// (`pos/modules/checkout/hooks` and its cover page), the only record of the apps there is.

/** What a bank's app said of a sale or a settlement. */
export type CardTerminalOutcome =
  | {
      /** The bank took it. */
      status: 'approved';
      /**
       * The bank's answer as it came: Khan Bank's `response`, Golomt's `PosResult`, TDB's and
       * Capitron's `ecrResult`.
       */
      reply: Record<string, unknown>;
      /** The receipt the app sent with it (Golomt's settlement), as text; null when none. */
      receipt: string | null;
    }
  | {
      /** The bank refused it, and nothing was taken. */
      status: 'declined';
      /** The bank's words, else its code. */
      reason: string;
    }
  | {
      /** The app did not answer before anything was sent: nothing was taken, so try again. */
      status: 'unreachable';
      reason: string;
    }
  | {
      /**
       * It was sent, but no answer said how it went: the card may have been charged, and the
       * terminal's screen tells. Trying again may charge it twice.
       */
      status: 'unknown';
      reason: string;
    };

/** A bank's app on this computer, for one terminal. */
export interface BankApp {
  /** Why the app does not answer; null when it does. */
  check: () => Promise<string | null>;
  /** Charges `amount`, in möngö, naming the sale `reference`. */
  charge: (amount: number, reference: string) => Promise<CardTerminalOutcome>;
  /** Settles the terminal (нэгтгэл); `reference` names it to the apps that keep one. */
  settle: (reference: string) => Promise<CardTerminalOutcome>;
}

/** How long a card may stay on the terminal: Golomt's app itself waits nine minutes for it. */
const PATIENCE = 10 * 60_000;

/** How long an app may take to say it runs. */
const CHECK_PATIENCE = 15_000;

/** Khan Bank's, TDB's and Capitron's apps take tögrög: 150050 möngö is "1500.5". */
const tugrik = (amount: number) => String(amount / 100);

/** Why a call to the app failed, in the browser's words. */
export const reasonOf = (error: unknown) => (error instanceof Error ? error.message : 'No answer');

/**
 * The app's answer. Throws when none came, or an error status or no JSON did: the card may have
 * been charged.
 */
const ask = async (url: URL | string, init: RequestInit = {}, patience = PATIENCE) => {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(patience) });

  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());

  const answer: unknown = await response.json();

  return answer;
};

/** An answer the bank's app never sends: how the sale went is not known. */
const unexpected = (answer: unknown): CardTerminalOutcome => ({
  status: 'unknown',
  reason: `Unexpected answer: ${JSON.stringify(answer).slice(0, 300)}`,
});

/**
 * Why nothing answers at `address`; null when something does. It reads no answer, since an app
 * may send no CORS headers outside its own paths.
 */
const answersAt = async (address: string) => {
  try {
    await fetch(address, { mode: 'no-cors', signal: AbortSignal.timeout(CHECK_PATIENCE) });

    return null;
  } catch (error) {
    return reasonOf(error);
  }
};

const KhanStatus = z.looseObject({ status_code: z.string() });

const KhanAnswer = z.object({
  status: z.boolean(),
  response: z.looseObject({
    /** "000" approves a sale; a settlement's is true. */
    response_code: z.union([z.string(), z.number(), z.boolean()]).optional(),
    response_msg: z.string().optional(),
    Exception: z.looseObject({ ErrorMessage: z.string().optional() }).optional(),
  }),
});

/**
 * Khan Bank's app: JSON posted to its address, `doSaleTransaction` or `doSettlement`. It says it
 * runs at /ajax/get-status-info. Old POS sent every sale bill type 1, since erxes issues the
 * eBarimt receipt.
 */
export const khanBankApp = (address: string | undefined): BankApp => {
  const base = address || 'http://localhost:27028';

  const send = async (
    request: { service_name: string; service_params: Record<string, string> },
    approves: (code: z.infer<typeof KhanAnswer>['response']['response_code']) => boolean,
  ): Promise<CardTerminalOutcome> => {
    const answer = await ask(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });

    const parsed = KhanAnswer.safeParse(answer);

    if (!parsed.success) return unexpected(answer);

    const { status, response } = parsed.data;

    if (status && approves(response.response_code))
      return { status: 'approved', reply: response, receipt: null };

    const code = response.response_code === undefined ? '' : `Code ${response.response_code}`;

    return {
      status: 'declined',
      reason: response.response_msg || response.Exception?.ErrorMessage || code,
    };
  };

  return {
    check: async () => {
      try {
        const answer = await ask(new URL('/ajax/get-status-info', base), {}, CHECK_PATIENCE);
        const parsed = KhanStatus.safeParse(answer);

        return parsed.success && parsed.data.status_code === 'ok'
          ? null
          : `Khan Bank's app says ${JSON.stringify(answer).slice(0, 300)}`;
      } catch (error) {
        return reasonOf(error);
      }
    },
    charge: async (amount, reference) =>
      send(
        {
          service_name: 'doSaleTransaction',
          service_params: { db_ref_no: reference, amount: tugrik(amount), vatps_bill_type: '1' },
        },
        (code) => code === '000',
      ),
    // Old POS read a settlement's true; "000" is what a sale's approval says.
    settle: async (reference) =>
      send(
        { service_name: 'doSettlement', service_params: { db_ref_no: reference } },
        (code) => code === true || code === '000',
      ),
  };
};

const GolomtAnswer = z.object({
  PosResult: jsonOf(
    z.looseObject({
      responseCode: z.string().optional(),
      responseDesc: z.string().optional(),
      /** A settlement's receipt: base64 of its UTF-8 text. */
      data: z.string().optional(),
    }),
  ),
});

/** What Golomt's app passes the terminal besides the operation, as old POS sent it. */
const GOLOMT_REQUEST = {
  bandWidth: '115200',
  timeout: '540000',
  currencyCode: '496',
  cMode: '',
  cMode2: '',
  additionalData: '',
  cardEntryMode: '',
  fileData: '',
};

/** Base64 of the request's UTF-8 JSON, as Golomt's app reads it. */
const base64Of = (request: Record<string, string>) =>
  btoa(
    Array.from(new TextEncoder().encode(JSON.stringify(request)), (byte) =>
      String.fromCodePoint(byte),
    ).join(''),
  );

/** The receipt's text from its base64; null when there is none. */
const receiptOf = (data: string | undefined) =>
  data && z.base64().safeParse(data).success
    ? new TextDecoder().decode(Uint8Array.from(atob(data), (char) => char.codePointAt(0) ?? 0))
    : null;

/**
 * Golomt Bank's app: the request as base64 JSON in its address, unescaped as old POS sent it, with
 * the terminal's id and serial port. Operation 1 charges a card, in möngö; 59 settles the
 * terminal and answers its receipt.
 */
export const golomtApp = (
  address: string | undefined,
  terminalId: string,
  devicePort: string | undefined,
): BankApp => {
  const base = address || 'http://localhost:8500';

  const send = async (request: Record<string, string>): Promise<CardTerminalOutcome> => {
    const data = base64Of({
      ...GOLOMT_REQUEST,
      ...request,
      portNo: devicePort || '9',
      terminalID: terminalId,
    });

    const answer = await ask(`${new URL('/requestToPos/message', base).href}?data=${data}`);
    const parsed = GolomtAnswer.safeParse(answer);

    if (!parsed.success) return unexpected(answer);

    const result = parsed.data.PosResult;

    if (result.responseCode === '00')
      return { status: 'approved', reply: result, receipt: receiptOf(result.data) };

    const code = result.responseCode === undefined ? '' : `Code ${result.responseCode}`;

    return { status: 'declined', reason: result.responseDesc || code };
  };

  return {
    check: async () => answersAt(base),
    charge: async (amount, reference) =>
      send({ operationCode: '1', amount: String(amount), requestID: reference }),
    settle: async () => send({ operationCode: '59', amount: '0', requestID: '0' }),
  };
};

const EcrAnswer = z.object({ ecrResult: z.looseObject({ RespCode: z.string() }) });

/** TDB's and Capitron's apps (ECR): a form posted to /ecrt1000, approved with RespCode "00". */
export const ecrApp = (address: string | undefined): BankApp => {
  const base = address || 'http://localhost:8088';

  const send = async (form: Record<string, string>): Promise<CardTerminalOutcome> => {
    const answer = await ask(new URL('/ecrt1000', base), {
      method: 'POST',
      body: new URLSearchParams(form),
    });

    const parsed = EcrAnswer.safeParse(answer);

    if (!parsed.success) return unexpected(answer);

    const { ecrResult } = parsed.data;

    // The apps give no words, so a refusal shows all they answered, as old POS showed it.
    return ecrResult.RespCode === '00'
      ? { status: 'approved', reply: ecrResult, receipt: null }
      : { status: 'declined', reason: JSON.stringify(ecrResult) };
  };

  return {
    check: async () => answersAt(base),
    charge: async (amount, reference) =>
      send({ operation: 'Sale', ecrRefNo: reference, amount: tugrik(amount) }),
    settle: async () => send({ operation: 'Settlement', hostIndex: '0', ecrRefNo: '0' }),
  };
};

import { z } from 'zod';
import { logger } from '~/logger';
import {
  Amount,
  basic,
  gatewayHttp,
  json,
  NO_INSTRUCTIONS,
  parse,
  qrInstructions,
  Text,
  tokenCache,
  toTugrug,
  withBearer,
  defineIntegration,
  field,
  secret,
  toggle,
  type ClientOptions,
  type CreateInvoiceInput,
  GatewayError,
} from '@erxes/plugin-sdk/integrations';

const log = logger.child({ component: 'toki' });

const keys = z
  .object({
    merchantId: field('Merchant ID'),
    username: field('Username').optional(),
    password: secret('Password').optional(),
    sandbox: toggle('Sandbox (staging-apps.toki.mn)'),
  })
  .refine((config) => !config.username === !config.password, {
    message: 'Fill in both the username and password for Toki QR, or neither',
    path: ['password'],
  });

type TokiConfig = z.output<typeof keys>;

const Answer = <T extends z.ZodType>(data: T) =>
  z.object({
    code: z.coerce.number().optional(),
    error: z.union([z.string(), z.object({ message: z.string().nullish() })]).nullish(),
    data: data.nullish(),
  });

const TokenAnswer = Answer(z.object({ accessToken: z.string().min(1) }));

const RequestAnswer = Answer(
  z.object({ requestId: Text.pipe(z.string().min(1)), transactionId: Text.nullish() }),
);

/**
 * A payment's status at Toki. A real Toki-app payment's answer has only status,
 * transNumber, merchantId, amount and its fee; a QR payment request's also
 * names the order it was made for (traceOrderId, the orderId erxes gave it).
 */
const StatusAnswer = Answer(
  z.object({
    status: z.string(),
    merchantId: Text.nullish(),
    amount: Amount.nullish(),
    transNumber: Text.nullish(),
    traceOrderId: Text.nullish(),
  }),
);

const NO_LOGIN = 'Toki needs the username and password to confirm payments';

/** Paid: COMPLETED is what a real Toki-app payment answers, APPROVED is in Toki's example. */
const isPaid = (status: string) => status === 'COMPLETED' || status === 'APPROVED';

/** The sandbox mini program's status answer: Toki documents only `status`; the rest, if sent, must match. */
const MiniProgramAnswer = z.object({
  statusCode: z.coerce.number().optional(),
  message: z.string().nullish(),
  data: z
    .object({
      status: z.string().nullish(),
      orderId: Text.nullish(),
      orderID: Text.nullish(),
      amount: Amount.nullish(),
      merchantId: Text.nullish(),
    })
    .nullish(),
});

const why = (answer: { code?: number; error?: string | { message?: string | null } | null }) =>
  (typeof answer.error === 'string' ? answer.error : answer.error?.message) ?? answer.code;

/**
 * What the invoice keeps for Toki: the QR request (checked by its transaction
 * id, cancelled by its request id) and the payment the mini program's callback
 * brought (checked with Toki's login in production, with the payer's token in
 * the sandbox).
 */
const State = z.object({
  tokiOrderId: z.string().optional(),
  tokiRequestId: z.string().optional(),
  tokiTransactionId: z.string().optional(),
  tokiTransRequestId: z.string().optional(),
  tokiPayerToken: z.string().optional(),
});

/** What Toki posts once the payer pays in the mini program. */
const MiniProgramCallback = z.object({
  orderID: Text,
  transRequestId: Text.pipe(z.string().min(1)),
  // Only the sandbox's check uses it.
  token: z.string().nullish(),
  amount: Amount,
});

// The static key from Toki's mini-program doc, for the sandbox's check: production refuses it.
const MINI_PROGRAM_API_KEY = 'shoppy123';

/** Toki's third-party API (username and password): merchant QR requests, and every payment's status. */
const thirdPartyApi = (
  config: TokiConfig & { username: string; password: string },
  options: ClientOptions,
) => {
  const send = gatewayHttp('Toki', 'https://ms-api.toki.mn/third-party-service/v1', options);

  const cache = tokenCache(`toki:${options.cacheKey ?? config.merchantId}`, async () => {
    const answer = parse(
      'Toki',
      TokenAnswer,
      await send('/auth/token', {
        headers: { Authorization: basic(config.username, config.password) },
      }),
      'no access token',
    );

    if (!answer.data) throw new GatewayError(`Toki gave no access token: ${why(answer)}`);

    return { token: answer.data.accessToken, expiresIn: 3000 };
  });

  const authorized = withBearer(send, cache.token);
  const call = (path: string, init?: RequestInit) => authorized(`/payment-request${path}`, init);

  return {
    async verify() {
      cache.forget();
      await cache.token();
    },
    async create(input: CreateInvoiceInput) {
      const answer = parse(
        'Toki',
        RequestAnswer,
        await call('/merchant-qr', {
          method: 'POST',
          body: json({
            successUrl: input.callbackUrl,
            failureUrl: input.callbackUrl,
            orderId: input.invoiceId,
            amount: toTugrug(input.amount),
            notes: input.description,
            merchantId: config.merchantId,
          }),
        }),
        'no payment request',
      );

      if (!answer.data || answer.code !== 200)
        throw new GatewayError(`Toki made no payment request: ${why(answer)}`);

      return answer.data;
    },
    /**
     * A payment's status by any of its ids: a QR's transaction id, or a Toki-app
     * payment's transRequestId, transactionID or transNumber.
     */
    async status(requestId: string) {
      const answer = parse(
        'Toki',
        StatusAnswer,
        await call(`/status?${new URLSearchParams({ requestId }).toString()}`),
        'an unreadable check',
      );

      if (!answer.data) throw new GatewayError(`Toki check failed: ${why(answer)}`);

      return answer.data;
    },
    async cancel(requestId: string) {
      await call(`/${encodeURIComponent(requestId)}`, { method: 'PATCH' });
    },
  };
};

type ThirdPartyApi = ReturnType<typeof thirdPartyApi>;

/**
 * Whether a mini-program payment is paid, for this merchant and amount: the
 * payment id to settle with when it is, null when not yet. Production asks the
 * third-party API with the login; the sandbox asks the mini program's own
 * check with the payer's token.
 */
const miniProgramCheck = (
  config: TokiConfig,
  options: ClientOptions,
  api: ThirdPartyApi | null,
) => {
  const sandbox = gatewayHttp('Toki', 'https://staging-apps.toki.mn', options);

  return async (
    payment: { transRequestId: string; token?: string | undefined },
    orderId: string | null,
    amount: number,
  ): Promise<string | null> => {
    if (!config.sandbox) {
      if (!api) throw new GatewayError(NO_LOGIN);

      const paid = await api.status(payment.transRequestId);

      if (!isPaid(paid.status)) return null;

      // Another invoice's QR payment, by any of its ids, even one settled before
      // payments were settled by transNumber.
      if (paid.traceOrderId != null && paid.traceOrderId !== orderId)
        throw new GatewayError('Toki payment belongs to another order');

      // The merchant that made the payment: Toki answers for other merchants' payments too.
      if (paid.merchantId !== config.merchantId)
        throw new GatewayError('Toki payment merchant does not match');

      if (paid.amount !== toTugrug(amount))
        throw new GatewayError('Toki payment amount does not match');

      // Settled by its transNumber: Toki answers for one payment by its
      // transRequestId, transactionID or transNumber, and core settles each
      // payment id once, so the payment pays one invoice whichever id was sent.
      if (!paid.transNumber) throw new GatewayError('Toki gave no transNumber for the payment');

      return paid.transNumber;
    }

    if (!payment.token) throw new GatewayError('Toki sent no payer token to check the payment');

    const query = new URLSearchParams({ transRequestId: payment.transRequestId }).toString();

    const answer = parse(
      'Toki',
      MiniProgramAnswer,
      await sandbox(`/jump/v1/shoppy/transaction-status?${query}`, {
        headers: { authorization: `bearer ${payment.token}`, im_api_key: MINI_PROGRAM_API_KEY },
      }),
      'an unreadable mini-program check',
    );

    if (answer.statusCode !== 200)
      throw new GatewayError(
        `Toki mini-program check failed: ${answer.message ?? answer.statusCode}`,
      );

    const data = answer.data ?? {};

    if (data.status !== 'COMPLETED') return null;

    const paidFor = data.orderId ?? data.orderID;

    if (orderId && paidFor != null && paidFor !== orderId)
      throw new GatewayError('Toki payment belongs to another order');

    if (data.amount != null && data.amount !== toTugrug(amount))
      throw new GatewayError('Toki payment amount does not match');

    if (data.merchantId != null && data.merchantId !== config.merchantId)
      throw new GatewayError('Toki payment merchant does not match');

    return payment.transRequestId;
  };
};

/** The third-party API when both the username and password are set (always in production), and the mini program's check. */
const tokiClient = (config: TokiConfig, options: ClientOptions) => {
  const { username, password } = config;

  const api =
    username && password ? thirdPartyApi({ ...config, username, password }, options) : null;

  return { config, api, miniProgramPaid: miniProgramCheck(config, options, api) };
};

/** The payment Toki's mini program posted, if it is this invoice's. */
const miniProgramCallback = (body: unknown, invoice: { invoiceId: string; amount: number }) => {
  const posted = MiniProgramCallback.safeParse(body);

  if (!posted.success) return null;

  if (posted.data.orderID !== invoice.invoiceId) return null;

  if (posted.data.amount !== toTugrug(invoice.amount)) return null;

  return {
    tokiTransRequestId: posted.data.transRequestId,
    ...(posted.data.token ? { tokiPayerToken: posted.data.token } : {}),
  };
};

/**
 * Toki (Unitel's super app), two ways to pay one invoice:
 *
 * - Mini program: the shop page runs inside Toki and passes `payment.inApp` to
 *   Toki's `buy()`. Toki then posts the payment to the callback, and `check`
 *   asks Toki whether it was paid: in production through the third-party API's
 *   login, in the sandbox through the mini program's own check with the
 *   payer's token.
 * - Merchant QR: the payer scans the request id in Toki. Made whenever the
 *   third-party API username and password are set, which production requires.
 *
 * Either payment is settled by Toki's transNumber, which Toki gives one
 * payment whichever of its ids it is asked by.
 */
export const toki = defineIntegration({
  key: 'toki',
  name: 'Toki',
  summary: "Unitel's super app: its mini program, or a QR code payers scan in Toki.",
  category: 'payments',
  countries: ['MN'],
  permission: 'payments.manage',
  keys,
  client: tokiClient,
  async verify({ config, api }) {
    // Production confirms every payment, Toki-app or QR, through the login. Checked
    // here, not in the keys, so a connection saved without it can still get it.
    if (!config.sandbox && !api) throw new GatewayError(NO_LOGIN);

    await api?.verify();
  },
  payments: {
    currencies: ['MNT'],
    refunds: 'none',
    pays: 'app-qr',
    async createInvoice({ config, api }, input) {
      const inApp = {
        app: 'toki',
        data: {
          merchantId: config.merchantId,
          amount: toTugrug(input.amount),
          orderId: input.invoiceId,
          description: input.description,
          callbackUrl: input.callbackUrl,
        },
      };

      if (!api) {
        // Nothing could confirm the payment.
        if (!config.sandbox) throw new GatewayError(NO_LOGIN);

        return {
          gatewayInvoiceId: input.invoiceId,
          payment: { ...NO_INSTRUCTIONS, inApp },
          state: { tokiOrderId: input.invoiceId },
        };
      }

      const request = await api.create(input);

      return {
        gatewayInvoiceId: request.requestId,
        payment: { ...(await qrInstructions(request.requestId)), inApp },
        state: {
          tokiOrderId: input.invoiceId,
          tokiRequestId: request.requestId,
          tokiTransactionId: request.transactionId ?? request.requestId,
        },
      };
    },
    callback: miniProgramCallback,
    async check({ api, miniProgramPaid }, { gatewayInvoiceId, amount, state }) {
      const stored = State.parse(state);
      let miniProgramError: Error | null = null;

      if (stored.tokiTransRequestId) {
        const payment = { transRequestId: stored.tokiTransRequestId, token: stored.tokiPayerToken };

        try {
          const paymentId = await miniProgramPaid(payment, stored.tokiOrderId ?? null, amount);

          if (paymentId) return { paid: true, paidAmount: amount, paymentId };
        } catch (error) {
          // Thrown below, or logged when the QR is paid: a payment Toki rejects mustn't hide a
          // paid QR.
          miniProgramError = error instanceof Error ? error : new GatewayError(String(error));
        }
      }

      // Invoices made before the mini program kept only the transaction id.
      const transactionId =
        stored.tokiTransactionId ?? (stored.tokiRequestId ? gatewayInvoiceId : null);

      const qr = api && transactionId ? await api.status(transactionId) : null;

      if (qr && transactionId && isPaid(qr.status)) {
        if (miniProgramError)
          log.warn(
            { invoice: stored.tokiOrderId ?? gatewayInvoiceId, err: miniProgramError },
            'the QR was paid while Toki refused the mini-program payment',
          );

        // Settled by its transNumber too, so its ids can't pay another invoice as a
        // Toki-app payment. QRs paid before kept their transaction id.
        return { paid: true, paidAmount: amount, paymentId: qr.transNumber ?? transactionId };
      }

      if (miniProgramError) throw miniProgramError;

      return { paid: false, paidAmount: 0, paymentId: null };
    },
    async cancel({ api }, { gatewayInvoiceId, state }) {
      const stored = State.parse(state);

      const requestId =
        stored.tokiRequestId ?? (stored.tokiTransactionId ? gatewayInvoiceId : null);

      // A mini-program payment has nothing to cancel at Toki.
      if (api && requestId) await api.cancel(requestId);
    },
    refund() {
      return Promise.reject(new GatewayError('Toki makes no refunds'));
    },
  },
});

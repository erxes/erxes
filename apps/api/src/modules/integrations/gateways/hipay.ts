import { z } from 'zod';
import { OutboundError } from '~/lib/outbound';
import {
  Amount,
  fromTugrug,
  gatewayHttp,
  json,
  parse,
  qrInstructions,
  Text,
  toTugrug,
  defineIntegration,
  field,
  httpsUrl,
  secret,
  type ClientOptions,
  type CreateInvoiceInput,
  GatewayError,
} from '@erxes/plugin-sdk/integrations';

const keys = z.object({
  entityId: field('Entity ID (client_id)'),
  clientSecret: secret('Client secret'),
  apiUrl: field('API address', httpsUrl()),
});

type HiPayConfig = z.output<typeof keys>;

/** HiPay answers an array of one object (or the object alone). */
const one = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value: unknown): unknown => (Array.isArray(value) ? value.at(0) : value), schema);

const Result = z.object({
  description: z.string().nullish(),
  message: z.string().nullish(),
});

const CheckoutAnswer = one(
  Result.extend({ checkoutId: z.string().nullish(), qrData: z.string().nullish() }),
);

const StatusAnswer = one(
  Result.extend({
    status: z.string().nullish(),
    amount: Amount.nullish(),
    paymentId: Text.nullish(),
  }),
);

const RefundAnswer = one(Result.extend({ correction_paymentId: Text.nullish() }));

type Result = z.infer<typeof Result>;

const failed = (answer: Result) => answer.description !== 'SUCCESS';

const why = (answer: Result) => answer.message ?? answer.description ?? 'refused';

/** HiPay's API for one merchant: the client secret is the bearer token. */
const hipayClient = (config: HiPayConfig, options: ClientOptions) => {
  const base = config.apiUrl.replace(/\/+$/, '');
  const send = gatewayHttp('HiPay', base, { ...options, hideErrorBody: true });
  const headers = { Authorization: `Bearer ${config.clientSecret}` };

  const post = (path: string, body: Record<string, unknown>) =>
    send(path, { method: 'POST', headers, body: json(body) });

  const status = async (checkoutId: string) =>
    parse(
      'HiPay',
      StatusAnswer,
      await send(
        `/checkout/get/${encodeURIComponent(checkoutId)}?${new URLSearchParams({ entityId: config.entityId }).toString()}`,
        { headers },
      ),
      'an unreadable checkout',
    );

  /**
   * The answer to a status request for a checkout that doesn't exist: wrong
   * credentials answer 401/403, an address that isn't HiPay's API answers no
   * JSON (or can't be reached), and HiPay itself answers JSON.
   */
  const probe = async () => {
    const fetch = options.fetch ?? globalThis.fetch;
    const path = `/checkout/get/0?${new URLSearchParams({ entityId: config.entityId }).toString()}`;

    const response = await fetch(`${base}${path}`, {
      headers: { ...headers, Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    }).catch((error: unknown) => {
      if (error instanceof OutboundError) throw error;

      throw new GatewayError(`HiPay can't be reached at ${base}: check the API address`);
    });

    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel();
      throw new GatewayError(`HiPay /checkout/get/0 answered ${response.status}`, response.status);
    }

    if (response.status >= 500) {
      await response.body?.cancel();
      throw new GatewayError(
        `HiPay answered ${response.status}: try again in a minute`,
        response.status,
      );
    }

    try {
      JSON.parse(await response.text());
    } catch {
      throw new GatewayError(
        `${base} answered ${response.status} but not as HiPay's API: check the API address`,
        response.status,
      );
    }
  };

  return { config, base, post, status, probe };
};

const createCheckout = async (
  { config, base, post }: ReturnType<typeof hipayClient>,
  input: CreateInvoiceInput,
) => {
  const answer = parse(
    'HiPay',
    CheckoutAnswer,
    await post('/checkout', {
      entityId: config.entityId,
      amount: toTugrug(input.amount),
      qrData: true,
      txndesc: input.description.slice(0, 255),
      redirect_uri: input.returnUrl,
      webhook_url: input.callbackUrl,
    }),
    'no checkout',
  );

  if (failed(answer) || !answer.checkoutId)
    throw new GatewayError(`HiPay made no checkout: ${why(answer)}`);

  const form = `${base}/payment?${new URLSearchParams({ checkoutId: answer.checkoutId }).toString()}`;
  const app = `${base}/pay/${encodeURIComponent(answer.checkoutId)}`;

  return {
    gatewayInvoiceId: answer.checkoutId,
    payment: await qrInstructions(
      answer.qrData ?? form,
      [
        { name: 'HiPay', link: app },
        { name: 'HiPay card', link: form },
      ],
      form,
    ),
  };
};

/**
 * HiPay checkouts (developers.hipay.mn): a checkout with a QR, its payment form
 * and app deeplink; checked by checkout id; a payment refunds whole, on the
 * day it was made. Its webhook and the form's return both reach core.
 */
export const hipay = defineIntegration({
  key: 'hipay',
  name: 'HiPay',
  summary: 'Checkouts payers pay by card, QR code or the HiPay app.',
  category: 'payments',
  countries: ['MN'],
  permission: 'payments.manage',
  keys,
  client: hipayClient,
  async verify({ probe }) {
    // No sign-in endpoint: the status of a checkout that doesn't exist tells credentials and address apart.
    await probe();
  },
  payments: {
    currencies: ['MNT'],
    refunds: 'full',
    pays: 'card',
    createInvoice: createCheckout,
    async check({ status }, { gatewayInvoiceId, amount }) {
      const answer = await status(gatewayInvoiceId);
      const paid = answer.status === 'paid';
      const paidAmount = paid ? (answer.amount ? fromTugrug(answer.amount) : amount) : 0;

      return {
        paid: paid && paidAmount >= amount,
        paidAmount,
        paymentId: paid ? (answer.paymentId ?? null) : null,
      };
    },
    async cancel({ config, post }, { gatewayInvoiceId }) {
      // HiPay needs the merchant too: without entityId the checkout stays payable.
      const answer = parse(
        'HiPay',
        CheckoutAnswer,
        await post('/checkout/cancel', { entityId: config.entityId, checkoutId: gatewayInvoiceId }),
        'an unreadable answer',
      );

      if (failed(answer)) throw new GatewayError(`HiPay kept the checkout: ${why(answer)}`);
    },
    async refund({ config, post }, { paymentId }) {
      const answer = parse(
        'HiPay',
        RefundAnswer,
        await post('/payment/cancel', { entityId: config.entityId, paymentId }),
        'an unreadable refund',
      );

      if (failed(answer)) throw new GatewayError(`HiPay refused the refund: ${why(answer)}`);

      return { refundId: answer.correction_paymentId ?? null };
    },
  },
});

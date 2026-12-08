import fetch from 'node-fetch';
import * as QRCode from 'qrcode';
import { redis } from 'erxes-api-shared/utils';
import { IModels } from '~/connectionResolvers';
import { ITransactionDocument } from '~/modules/payment/@types/transactions';
import { BaseAPI } from '~/apis/base';
import { PAYMENTS, PAYMENT_STATUS } from '~/constants';

/**
 * One Toki payment method, two ways to pay:
 *
 * 1. Mini program: the shop page runs inside the Toki app and calls Toki's
 *    `buy()` bridge with the data returned by createInvoice(). Toki then POSTs
 *    { orderID, transRequestId, token, amount, ... } to our callback.
 *    Needs the merchant id, and in production the shop's Toki API key to
 *    confirm the payment with Toki.
 * 2. QR (merchant QR): erxes creates a QR through Toki's third-party API.
 *    Needs a username and password, so it is only used when both are set.
 *
 * The widget picks the flow: Toki bridge present -> mini program, else QR.
 */

// Static key from Toki's mini-program doc, for its staging host only:
// production rejects it ("Invalid token provided") and wants the shop's API key
const MINI_PROGRAM_API_KEY = 'shoppy123';
// Toki's fixed merchant id for its staging environment
const STAGING_MERCHANT_ID = '61adea785b8283f5752485b3';
// The customer token from the callback stays valid until Toki issues a new one
const MINI_PROGRAM_TTL = 7 * 24 * 60 * 60;

// ---- Untrusted input and provider replies ----

// Callback bodies come from outside, so every field is unknown until checked
export type TokiCallbackData = {
  // mini-program callback (per Toki's doc)
  orderID?: unknown;
  transactionID?: unknown;
  status?: unknown;
  statusCode?: unknown;
  transRequestId?: unknown;
  token?: unknown;
  amount?: unknown;
  // QR notification / success-failure redirect
  traceOrderId?: unknown;
  orderId?: unknown;
  transactionId?: unknown;
  merchantId?: unknown;
};

type TokiReply<T> = {
  code?: number;
  statusCode?: number;
  message?: string;
  error?: { message?: string };
  data?: T;
};

type TokiTokenData = { accessToken?: unknown };
type TokiQrData = { requestId?: unknown; transactionId?: unknown };
type TokiQrStatusData = { status?: unknown };
type TokiMiniProgramStatusData = {
  status?: unknown;
  orderId?: unknown;
  orderID?: unknown;
  amount?: unknown;
  merchantId?: unknown;
};

// What the shop page passes to Toki's buy() inside the Toki app
export type TokiMiniProgramData = {
  merchantId: string;
  amount: number;
  orderId: string;
  description: string;
  callbackUrl: string;
};

// Saved as transaction.response and read by the payment widget. No
// miniProgram when it can't be confirmed (production without the API key).
export type TokiInvoiceResult = {
  miniProgram?: TokiMiniProgramData;
  requestId?: string;
  transactionId?: string;
  qrData?: string;
  qrError?: string;
};

// A non-empty string or number from untrusted input, as a string
const asText = (value: unknown): string | undefined => {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
};

// A finite number from untrusted input ("5" and 5 both work)
const asAmount = (value: unknown): number | undefined => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Parses a provider reply; null when the body is not JSON
const readReply = async <T>(response: {
  json: () => Promise<unknown>;
}): Promise<TokiReply<T> | null> => {
  const body = await response.json().catch(() => null);
  return body && typeof body === 'object' ? (body as TokiReply<T>) : null;
};

// The customer's token is kept in Redis, not in transaction.response,
// because transaction.response is readable through GraphQL. The confirmed
// payment and the latest unconfirmed callback are kept under separate keys.
const miniProgramKey = (transactionId: string) => `toki_mp_${transactionId}`;
const unverifiedKey = (transactionId: string) =>
  `toki_mp_unverified_${transactionId}`;

type MiniProgramPayment = { transRequestId: string; token: string };

// What check() asks Toki about: the confirmed payment, else the latest callback
const getMiniProgramPayment = async (
  transactionId: string,
): Promise<MiniProgramPayment | null> => {
  const raw =
    (await redis.get(miniProgramKey(transactionId))) ||
    (await redis.get(unverifiedKey(transactionId)));
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    const { transRequestId, token } = parsed as Record<string, unknown>;
    const id = asText(transRequestId);
    const tok = asText(token);

    return id && tok ? { transRequestId: id, token: tok } : null;
  } catch {
    return null;
  }
};

// Remembers the Toki payment so check() can poll it later. An unverified
// callback replaces only the previous unverified one, so a bad callback can't
// block a later real one; it never replaces a confirmed payment.
const rememberMiniProgramPayment = async (
  transactionId: string,
  payment: MiniProgramPayment,
  verified: boolean,
) => {
  const key = verified
    ? miniProgramKey(transactionId)
    : unverifiedKey(transactionId);

  await redis.set(key, JSON.stringify(payment), 'EX', MINI_PROGRAM_TTL);
};

// How long a claimed Toki payment stays locked in Redis; the paid transaction
// keeps the id permanently (response.tokiTransRequestId) after that.
const CLAIM_TTL = 365 * 24 * 60 * 60;

// One Toki payment (transRequestId) may settle only one erxes transaction.
// Toki's status check does not say which order a payment was for, so without
// this the same completed payment could be replayed against other orders.
const claimMiniProgramPayment = async (
  models: IModels,
  transactionId: string,
  transRequestId: string,
) => {
  const claimKey = `toki_mp_claim_${transRequestId}`;

  await redis.set(claimKey, transactionId, 'EX', CLAIM_TTL, 'NX');
  const owner = await redis.get(claimKey);

  const settledElsewhere = await models.Transactions.findOne({
    _id: { $ne: transactionId },
    'response.tokiTransRequestId': transRequestId,
  });

  if ((owner && owner !== transactionId) || settledElsewhere) {
    throw new Error('This Toki payment was already used for another order');
  }
};

// The one place a verified mini-program payment is settled, used by both
// Toki's callback and status polling: claim the Toki payment for this
// transaction, then record it on the transaction so the binding outlives the
// Redis claim. Call only after Toki has confirmed the payment as paid.
const settleMiniProgramPayment = async (
  models: IModels,
  transactionId: string,
  payment: MiniProgramPayment,
) => {
  await claimMiniProgramPayment(models, transactionId, payment.transRequestId);

  // One order takes one Toki payment. Conditional, so when two different
  // payments for the same order settle at once, only one is recorded and the
  // other is refused and logged instead of overwriting it.
  const bound = await models.Transactions.updateOne(
    {
      _id: transactionId,
      'response.tokiTransRequestId': { $in: [null, payment.transRequestId] },
    },
    { $set: { 'response.tokiTransRequestId': payment.transRequestId } },
  );

  if (!bound.matchedCount) {
    console.error(
      '[TOKI][SETTLE] Order already paid with another Toki payment',
      {
        transactionId,
        transRequestId: payment.transRequestId,
      },
    );
    throw new Error('This order was already paid with another Toki payment');
  }

  await rememberMiniProgramPayment(transactionId, payment, true);
};

const markPaid = async (
  models: IModels,
  transaction: ITransactionDocument,
  extra: Record<string, unknown> = {},
) => {
  await models.Transactions.updateOne(
    { _id: transaction._id },
    { $set: { status: PAYMENT_STATUS.PAID, updatedAt: new Date(), ...extra } },
  );

  return models.Transactions.getTransaction({ _id: transaction._id });
};

const getTokiTransaction = async (models: IModels, _id: string) => {
  const transaction = await models.Transactions.getTransaction({ _id });
  const payment = await models.PaymentMethods.getPayment(transaction.paymentId);

  if (payment.kind !== PAYMENTS.toki.kind) {
    throw new Error('Payment config type is mismatched');
  }

  return { transaction, payment };
};

// QR statuses after which the payment can no longer succeed
const QR_TERMINAL_STATUSES = new Set<string>([
  PAYMENT_STATUS.CANCELLED,
  PAYMENT_STATUS.FAILED,
  PAYMENT_STATUS.EXPIRED,
]);

// Mini-program callback, per Toki's doc:
// { orderID, transactionID, status, statusCode, transRequestId, token, amount }
const miniProgramCallback = async (
  models: IModels,
  data: TokiCallbackData,
) => {
  const orderID = asText(data.orderID);
  const transRequestId = asText(data.transRequestId);
  const token = asText(data.token);
  const amount = asAmount(data.amount);

  if (!orderID) {
    throw new Error('orderID is required');
  }

  const { transaction, payment } = await getTokiTransaction(models, orderID);

  if (transaction.status === PAYMENT_STATUS.PAID) {
    // A different Toki payment for a paid order: logged, so a double payment
    // can be found and refunded (not verified with Toki)
    const paidWith = transaction.response?.tokiTransRequestId;
    if (transRequestId && paidWith && transRequestId !== paidWith) {
      console.warn('[TOKI][CALLBACK] Another Toki payment for a paid order', {
        transactionId: String(transaction._id),
        transRequestId,
        paidWith,
      });
    }

    return transaction;
  }

  if (amount === undefined || amount !== Number(transaction.amount)) {
    throw new Error('Amount mismatch');
  }

  if (!transRequestId || !token) {
    throw new Error('transRequestId and token are required');
  }

  const supplied: MiniProgramPayment = { transRequestId, token };

  const transactionId = String(transaction._id);

  // Unverified: kept before asking Toki, so the re-check jobs can ask again
  // when Toki can't confirm it now. Replaces only an earlier unverified
  // callback, and claims nothing.
  await rememberMiniProgramPayment(transactionId, supplied, false);

  // Source of truth: Toki must say the payment is COMPLETED. If Toki's reply
  // names an order, amount or merchant, they must match this transaction.
  const status = await new TokiAPI(
    payment.config,
    undefined,
    models,
  ).checkMiniProgramPayment(transaction, supplied);

  if (status !== PAYMENT_STATUS.PAID) {
    return transaction;
  }

  // Rejects a Toki payment that was already used for another order
  await settleMiniProgramPayment(models, transactionId, supplied);

  return markPaid(models, transaction);
};

// QR flow: Toki's notification or the success/failure redirect
const qrCallback = async (models: IModels, data: TokiCallbackData) => {
  const id =
    asText(data.traceOrderId) ||
    asText(data.orderId) ||
    asText(data.transactionId);
  const merchantId = asText(data.merchantId);
  const amount = asAmount(data.amount);

  if (!id) {
    throw new Error('transaction id is required');
  }

  const { transaction, payment } = await getTokiTransaction(models, id);

  if (
    merchantId &&
    payment.config.tokiMerchantId &&
    merchantId !== payment.config.tokiMerchantId
  ) {
    throw new Error('Merchant ID mismatch');
  }

  if (
    data.amount !== undefined &&
    amount !== Number(transaction.amount)
  ) {
    throw new Error('Amount mismatch');
  }

  const status = await new TokiAPI(
    payment.config,
    undefined,
    models,
  ).checkInvoice(transaction);

  if (status === PAYMENT_STATUS.PAID) {
    return markPaid(models, transaction);
  }

  // Cancelled, failed or expired at Toki: record it, so the customer sees the
  // outcome instead of a payment that stays pending. Never downgrades a paid one.
  if (QR_TERMINAL_STATUSES.has(status)) {
    await models.Transactions.updateOne(
      { _id: transaction._id, status: PAYMENT_STATUS.PENDING },
      { $set: { status, updatedAt: new Date() } },
    );

    return models.Transactions.getTransaction({ _id: transaction._id });
  }

  return transaction;
};

export const tokiCallbackHandler = async (
  models: IModels,
  data: TokiCallbackData,
) => {
  try {
    if (asText(data.orderID) || asText(data.transRequestId)) {
      return await miniProgramCallback(models, data);
    }

    return await qrCallback(models, data);
  } catch (e) {
    console.error('[TOKI][CALLBACK] Error', e);
    throw new Error(`Toki callback failed: ${errorMessage(e)}`);
  }
};

/**
 * Settings rules shared by add (`authorize`) and edit (`paymentEdit`):
 * a merchant ID is required unless the environment is staging, the QR
 * username and password are set together or not at all, and a production
 * setup without QR (mini program only) needs the API key.
 */
export const validateTokiConfig = (config: {
  tokiMerchantId?: unknown;
  tokiEnvironment?: unknown;
  tokiApiKey?: unknown;
  tokiUsername?: unknown;
  tokiPassword?: unknown;
}) => {
  const staging = config.tokiEnvironment === 'staging';

  if (!asText(config.tokiMerchantId) && !staging) {
    throw new Error('Merchant ID is required');
  }

  const hasQr = !!asText(config.tokiUsername);

  if (hasQr !== !!asText(config.tokiPassword)) {
    throw new Error(
      'Fill in both username and password for Toki QR, or leave both empty',
    );
  }

  // Mini program only: in production Toki confirms its payments only with the
  // shop's API key. Not required with QR, since a QR-only shop may have none.
  if (!staging && !hasQr && !asText(config.tokiApiKey)) {
    throw new Error(
      'API key is required for the Toki mini program (Client Portal → Toki → API key)',
    );
  }
};

export interface ITokiConfig {
  tokiMerchantId: string;
  tokiEnvironment?: 'production' | 'staging';
  // Mini program in production: the shop's API key from Toki, the same one the
  // client portal's Toki login uses
  tokiApiKey?: string;
  // QR only; leave both empty to use the mini program only
  tokiUsername?: string;
  tokiPassword?: string;
}

export class TokiAPI extends BaseAPI {
  private readonly merchantId: string;
  private readonly environment: 'production' | 'staging';
  private readonly apiKey?: string;
  private readonly username?: string;
  private readonly password?: string;
  private readonly domain?: string;
  // Needed to settle mini-program payments found by status polling
  private readonly models?: IModels;
  // The settings as saved, for validation in authorize()
  private readonly settings: ITokiConfig;

  constructor(config: ITokiConfig, domain?: string, models?: IModels) {
    super(config);

    this.models = models;
    this.settings = config;

    this.environment =
      config.tokiEnvironment === 'staging' ? 'staging' : 'production';
    this.merchantId =
      config.tokiMerchantId ||
      (this.environment === 'staging' ? STAGING_MERCHANT_ID : '');
    // Trimmed: a pasted value with a stray space makes Toki reject the login
    this.apiKey = asText(config.tokiApiKey);
    this.username = asText(config.tokiUsername);
    this.password = asText(config.tokiPassword);
    this.domain = domain;
    this.apiUrl = PAYMENTS.toki.apiUrl;
  }

  private get hasQrCredentials() {
    return !!(this.username && this.password);
  }

  private get callbackUrl() {
    return `${this.domain}/pl:payment/callback/${PAYMENTS.toki.kind}`;
  }

  // Runs when the payment method is saved
  async authorize() {
    validateTokiConfig(this.settings);

    if (!this.hasQrCredentials) {
      return { success: true, message: 'Mini program only' };
    }

    // Throws with Toki's message if the login is rejected
    await this.getHeaders();

    return { success: true, message: 'Authorized' };
  }

  // QR flow only: logs in to Toki's third-party API
  async getHeaders() {
    if (!this.hasQrCredentials) {
      throw new Error('Toki QR username and password are not configured');
    }

    const cacheKey = `toki_token_${this.merchantId}_${this.username}`;
    const cached = await redis.get(cacheKey);

    if (cached) {
      return {
        Authorization: `Bearer ${cached}`,
        'Content-Type': 'application/json',
      };
    }

    const basicToken = Buffer.from(
      `${this.username}:${this.password}`,
    ).toString('base64');

    const response = await this.request({
      method: 'GET',
      path: PAYMENTS.toki.actions.getToken,
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${basicToken}`,
      },
    });

    const res = await readReply<TokiTokenData>(response);
    const accessToken = asText(res?.data?.accessToken);

    if (response.status !== 200 || res?.error || !accessToken) {
      console.error('[TOKI][AUTH] Login failed', {
        status: response.status,
        merchantId: this.merchantId,
        username: this.username,
        error: res?.error?.message,
      });

      throw new Error(
        `Toki login failed (HTTP ${response.status}): ${
          res?.error?.message || 'unknown error'
        }`,
      );
    }

    // The token lasts 14 days; refresh hourly to be safe
    await redis.set(cacheKey, accessToken, 'EX', 3600);

    return {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    };
  }

  // In production Toki confirms mini-program payments only with the shop's
  // API key, so without it the mini program is not offered at all
  private get canConfirmMiniProgram() {
    return this.environment === 'staging' || !!this.apiKey;
  }

  async createInvoice(transaction: ITransactionDocument) {
    const transactionId = String(transaction._id);
    const description = transaction.description || 'Payment';

    if (!this.canConfirmMiniProgram && !this.hasQrCredentials) {
      throw new Error('Toki API key is not set in the Toki payment settings');
    }

    const result: TokiInvoiceResult = {};

    if (this.canConfirmMiniProgram) {
      // What the shop page passes to Toki's buy() inside the Toki app
      result.miniProgram = {
        merchantId: this.merchantId,
        amount: transaction.amount,
        orderId: transactionId,
        description,
        callbackUrl: this.callbackUrl,
      };
    }

    if (!this.hasQrCredentials) {
      return result;
    }

    try {
      Object.assign(
        result,
        await this.createQr(transactionId, transaction.amount, description),
      );
    } catch (e) {
      console.error('[TOKI][CREATE QR] Error', e);
      result.qrError = errorMessage(e);
    }

    return result;
  }

  private async createQr(
    transactionId: string,
    amount: number,
    description: string,
  ) {
    const returnUrl = `${this.callbackUrl}?transactionId=${transactionId}`;

    const response = await this.request({
      method: 'POST',
      path: PAYMENTS.toki.actions.invoice,
      headers: await this.getHeaders(),
      data: {
        successUrl: returnUrl,
        failureUrl: returnUrl,
        orderId: transactionId,
        amount,
        notes: description,
        merchantId: this.merchantId,
      },
    });

    const res = await readReply<TokiQrData>(response);

    if (!res) {
      throw new Error(`Toki returned a non-JSON response (HTTP ${response.status})`);
    }

    if (res.error || res.code !== 200) {
      throw new Error(
        res.error?.message || `Failed to create Toki QR (HTTP ${response.status})`,
      );
    }

    const requestId = asText(res.data?.requestId);

    if (!requestId) {
      throw new Error('Toki QR response has no requestId');
    }

    return {
      requestId,
      transactionId: asText(res.data?.transactionId),
      qrData: await QRCode.toDataURL(requestId),
    };
  }

  // Where to ask Toki about a mini-program payment. Production uses Toki's shop
  // API the way the client portal's Toki login does: the payer's token and the
  // shop's API key. Staging keeps the doc's host and static key.
  private miniProgramStatusRequest(token: string): {
    url: string;
    headers: Record<string, string>;
  } {
    if (this.environment === 'staging') {
      return {
        url: `${PAYMENTS.toki.miniProgramStagingUrl}/jump/v1/shoppy/transaction-status`,
        headers: {
          'Content-Type': 'application/json',
          authorization: `bearer ${token}`,
          im_api_key: MINI_PROGRAM_API_KEY,
        },
      };
    }

    if (!this.apiKey) {
      throw new Error('Toki API key is not set in the Toki payment settings');
    }

    return {
      url: `${PAYMENTS.toki.apiUrl}/${PAYMENTS.toki.actions.miniProgramStatus}`,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'api-key': this.apiKey,
      },
    };
  }

  // Paid only when Toki confirms COMPLETED for this order id and amount
  async checkMiniProgramPayment(
    transaction: ITransactionDocument,
    { transRequestId, token }: MiniProgramPayment,
  ) {
    const { url, headers } = this.miniProgramStatusRequest(token);

    const response = await fetch(
      `${url}?transRequestId=${encodeURIComponent(transRequestId)}`,
      { method: 'GET', headers },
    );

    const res = await readReply<TokiMiniProgramStatusData>(response);
    // The shop API answers with statusCode, the third-party API with code
    const code = res?.statusCode ?? res?.code;

    if (!response.ok || !res || (code !== undefined && code !== 200)) {
      throw new Error(
        res?.message ||
          res?.error?.message ||
          `Toki transaction-status failed (HTTP ${response.status})`,
      );
    }

    const data: TokiMiniProgramStatusData = res.data || {};

    // Field names only, no values: shows whether Toki's reply names the order
    // and amount, so they can be made required once Toki is known to send them
    console.log('[TOKI][MP] transaction-status reply', {
      transactionId: String(transaction._id),
      status: data.status,
      fields: Object.keys(res),
      dataFields: Object.keys(data),
    });

    if (data.status !== 'COMPLETED') {
      return PAYMENT_STATUS.PENDING;
    }

    // Toki's documented reply is only { status }. If it does name the order,
    // amount or merchant, they must match this transaction.
    const providerOrderId = data.orderId ?? data.orderID;
    const providerMerchantId = asText(data.merchantId);

    if (
      providerOrderId !== undefined &&
      asText(providerOrderId) !== String(transaction._id)
    ) {
      throw new Error('Toki payment belongs to another order');
    }

    if (
      data.amount !== undefined &&
      asAmount(data.amount) !== Number(transaction.amount)
    ) {
      throw new Error('Toki payment amount does not match');
    }

    if (
      data.merchantId !== undefined &&
      providerMerchantId !== this.merchantId
    ) {
      throw new Error('Toki payment merchant does not match');
    }

    return PAYMENT_STATUS.PAID;
  }

  private async checkQr(requestId: string) {
    const response = await this.request({
      method: 'GET',
      path: `${PAYMENTS.toki.actions.checkInvoice}/status`,
      params: { requestId },
      headers: await this.getHeaders(),
    });

    const res = await readReply<TokiQrStatusData>(response);

    if (!res || res.error || res.code !== 200) {
      throw new Error(
        res?.error?.message ||
          `Failed to check Toki QR status (HTTP ${response.status})`,
      );
    }

    switch (res.data?.status) {
      case 'APPROVED':
        return PAYMENT_STATUS.PAID;
      case 'CANCELLED':
        return PAYMENT_STATUS.CANCELLED;
      case 'EXPIRED':
        return PAYMENT_STATUS.EXPIRED;
      default:
        return PAYMENT_STATUS.PENDING;
    }
  }

  private async check(transaction: ITransactionDocument) {
    try {
      // Paid inside the Toki app: Toki's callback stored these
      const transactionId = String(transaction._id);
      const miniProgram = await getMiniProgramPayment(transactionId);
      let miniProgramError: unknown;

      if (miniProgram) {
        try {
          const status = await this.checkMiniProgramPayment(
            transaction,
            miniProgram,
          );

          if (status === PAYMENT_STATUS.PAID) {
            // Without models the payment cannot be claimed, so not paid yet
            if (!this.models) {
              console.warn(
                '[TOKI][CHECK] No models; cannot settle',
                transactionId,
              );
              return PAYMENT_STATUS.PENDING;
            }

            await settleMiniProgramPayment(
              this.models,
              transactionId,
              miniProgram,
            );

            return PAYMENT_STATUS.PAID;
          }
        } catch (e) {
          // Kept for after the QR check: a bad callback must not hide a QR
          miniProgramError = e;
        }
      }

      const requestId = transaction.response?.requestId;
      if (requestId && this.hasQrCredentials) {
        const qrStatus = await this.checkQr(requestId);

        // While a Toki-app payment is unconfirmed, only a paid QR decides;
        // an expired QR must not end the re-checks
        if (qrStatus === PAYMENT_STATUS.PAID || !miniProgram) {
          return qrStatus;
        }
      }

      if (miniProgramError) {
        throw miniProgramError;
      }

      // Not confirmed yet, or no callback so far
      return PAYMENT_STATUS.PENDING;
    } catch (e) {
      console.error('[TOKI][CHECK] Error', e);
      throw new Error(errorMessage(e));
    }
  }

  async checkInvoice(transaction: ITransactionDocument) {
    // NOTE: uncomment next line for testing purposes
    // return PAYMENT_STATUS.PAID;
    return this.check(transaction);
  }

  async manualCheck(transaction: ITransactionDocument) {
    return this.check(transaction);
  }

  async cancelInvoice(transaction: ITransactionDocument) {
    const requestId = transaction.response?.requestId;

    // Mini-program payments have nothing to cancel on Toki's side
    if (!requestId || !this.hasQrCredentials) {
      return {};
    }

    try {
      const response = await this.request({
        method: 'PATCH',
        path: `${PAYMENTS.toki.actions.cancelInvoice}/${requestId}`,
        headers: await this.getHeaders(),
      });

      const res = await readReply<unknown>(response);

      if (!res || res.error || res.code !== 200) {
        throw new Error(res?.error?.message || 'Failed to cancel Toki QR');
      }

      return res.data;
    } catch (e) {
      console.error('[TOKI][CANCEL] Error', e);
      return { error: errorMessage(e) };
    }
  }
}

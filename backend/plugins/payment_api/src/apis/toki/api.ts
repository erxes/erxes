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
 * 2. QR (merchant QR): erxes creates a QR through Toki's third-party API.
 *
 * In production both are confirmed through Toki's third-party API, so the
 * username and password are required. On staging the mini program uses the
 * doc's staging host, and QR is only used when both are set.
 *
 * The widget picks the flow: Toki bridge present -> mini program, else QR.
 */

// Static key from Toki's mini-program doc, for its staging host only:
// production answers "Invalid token provided" to it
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
// A real Toki-app payment's payment-request/status reply has only status,
// transNumber, fee, merchantId and amount: nothing names the order
type TokiPaymentStatusData = {
  status?: unknown;
  merchantId?: unknown;
  amount?: unknown;
  transNumber?: unknown;
};
// Staging only: the mini-program doc's reply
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

// Saved as transaction.response and read by the payment widget
export type TokiInvoiceResult = {
  miniProgram: TokiMiniProgramData;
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

// Paid in payment-request/status: COMPLETED is what a real Toki-app payment
// answers, APPROVED is in Toki's example reply
const isTokiPaid = (status: unknown) =>
  status === 'COMPLETED' || status === 'APPROVED';

// Parses a provider reply; null when the body is not JSON
const readReply = async <T>(response: {
  json: () => Promise<unknown>;
}): Promise<TokiReply<T> | null> => {
  const body = await response.json().catch(() => null);
  return body && typeof body === 'object' ? (body as TokiReply<T>) : null;
};

// The callback's payment id (and on staging the customer's token) is kept in
// Redis, not in transaction.response, because transaction.response is
// readable through GraphQL. The confirmed payment and the latest unconfirmed
// callback are kept under separate keys.
const miniProgramKey = (transactionId: string) => `toki_mp_${transactionId}`;
const unverifiedKey = (transactionId: string) =>
  `toki_mp_unverified_${transactionId}`;

// The token is used only on staging; production checks with the login
type MiniProgramPayment = { transRequestId: string; token?: string };

// Toki's answer about a mini-program payment. transNumber (production) is
// Toki's number for the payment, claimed with its transRequestId.
type MiniProgramCheck = { status: string; transNumber?: string };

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

    return id ? { transRequestId: id, token: asText(token) } : null;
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
// keeps its ids after that (response.tokiTransRequestId or its QR's requestId
// and transactionId, and response.tokiTransNumber).
const CLAIM_TTL = 365 * 24 * 60 * 60;

// One Toki payment, Toki-app or QR, may settle only one erxes transaction.
// Toki's status check does not say which order a payment was for, and it
// answers for one payment by several ids (a Toki-app payment's transRequestId
// or transactionID, a QR's requestId, any payment's transNumber), so without
// this a paid payment could be sent again, by any of its ids, as a Toki-app
// payment for another order. The transNumber from Toki's reply is claimed too
// (always in production; staging has none).
const claimTokiPayment = async (
  models: IModels,
  transactionId: string,
  ids: string[],
  transNumber?: string,
) => {
  const claimKeys = ids.map((id) => `toki_mp_claim_${id}`);
  if (transNumber) {
    claimKeys.push(`toki_mp_claim_number_${transNumber}`);
  }

  const claims = await Promise.all(
    claimKeys.map(async (claimKey) => {
      const created = await redis.set(
        claimKey,
        transactionId,
        'EX',
        CLAIM_TTL,
        'NX',
      );

      return {
        claimKey,
        created: created === 'OK',
        owner: await redis.get(claimKey),
      };
    }),
  );

  // Also another order's own QR: it outlives the Redis claim, and covers QR
  // payments settled before QR payments were claimed
  const settledElsewhere = await models.Transactions.findOne({
    _id: { $ne: transactionId },
    paymentKind: PAYMENTS.toki.kind,
    $or: [
      { 'response.tokiTransRequestId': { $in: ids } },
      { 'response.requestId': { $in: ids } },
      { 'response.transactionId': { $in: ids } },
      ...(transNumber ? [{ 'response.tokiTransNumber': transNumber }] : []),
    ],
  });

  if (
    claims.some(({ owner }) => owner && owner !== transactionId) ||
    settledElsewhere
  ) {
    // Releases what this attempt claimed, so a refused id can't keep the
    // payment's own order from settling
    await Promise.all(
      claims
        .filter(({ created }) => created)
        .map(({ claimKey }) => redis.del(claimKey)),
    );

    throw new Error('This Toki payment was already used for another order');
  }
};

// One order takes one Toki payment, Toki-app or QR (response.tokiTransRequestId
// holds its transRequestId, or the QR's requestId). Conditional, so when two
// payments for the same order settle at once, or another one already paid it,
// only one is accepted and the other is refused and logged for a refund.
const bindTokiPayment = async (
  models: IModels,
  transactionId: string,
  paymentId: string,
  transNumber?: string,
) => {
  const bound = await models.Transactions.updateOne(
    {
      _id: transactionId,
      $or: [
        { 'response.tokiTransRequestId': paymentId },
        {
          'response.tokiTransRequestId': null,
          status: { $ne: PAYMENT_STATUS.PAID },
        },
      ],
    },
    {
      $set: {
        'response.tokiTransRequestId': paymentId,
        ...(transNumber ? { 'response.tokiTransNumber': transNumber } : {}),
      },
    },
  );

  if (!bound.matchedCount) {
    console.error(
      '[TOKI][SETTLE] Order already paid with another Toki payment',
      { transactionId, transRequestId: paymentId },
    );
    throw new Error('This order was already paid with another Toki payment');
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
  transNumber?: string,
) => {
  await claimTokiPayment(
    models,
    transactionId,
    [payment.transRequestId],
    transNumber,
  );

  await bindTokiPayment(
    models,
    transactionId,
    payment.transRequestId,
    transNumber,
  );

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
    // A different Toki payment for a paid order (also one paid by QR): logged,
    // so a double payment can be found and refunded (not verified with Toki)
    const paidWith = transaction.response?.tokiTransRequestId;
    if (transRequestId && transRequestId !== paidWith) {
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

  if (!transRequestId) {
    throw new Error('transRequestId is required');
  }

  // The customer's token is needed only for the staging check, so production
  // does not keep it
  const supplied: MiniProgramPayment =
    payment.config?.tokiEnvironment === 'staging'
      ? { transRequestId, token }
      : { transRequestId };

  const transactionId = String(transaction._id);

  // Unverified: kept before asking Toki, so the re-check jobs can ask again
  // when Toki can't confirm it now. Replaces only an earlier unverified
  // callback, and claims nothing.
  await rememberMiniProgramPayment(transactionId, supplied, false);

  const api = new TokiAPI(payment.config, undefined, models);

  // Source of truth: Toki must say the payment is paid, for this merchant and
  // amount (see checkMiniProgramPayment)
  const { status, transNumber } = await api.checkMiniProgramPayment(
    transaction,
    supplied,
  );

  if (status !== PAYMENT_STATUS.PAID) {
    return transaction;
  }

  // Rejects a Toki payment that was already used for another order
  await settleMiniProgramPayment(models, transactionId, supplied, transNumber);
  await api.claimPaidQrToo(transaction);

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
 * production needs the merchant ID, username and password, since Toki
 * confirms every payment through its login; on staging all are optional, but
 * the username and password go together.
 */
export const validateTokiConfig = (config: {
  tokiMerchantId?: unknown;
  tokiEnvironment?: unknown;
  tokiUsername?: unknown;
  tokiPassword?: unknown;
}) => {
  const staging = config.tokiEnvironment === 'staging';

  if (!asText(config.tokiMerchantId) && !staging) {
    throw new Error('Merchant ID is required');
  }

  const username = !!asText(config.tokiUsername);
  const password = !!asText(config.tokiPassword);

  if (!staging && !(username && password)) {
    throw new Error('Toki username and password are required');
  }

  if (username !== password) {
    throw new Error(
      'Fill in both the Toki username and password, or leave both empty',
    );
  }
};

export interface ITokiConfig {
  tokiMerchantId: string;
  tokiEnvironment?: 'production' | 'staging';
  // Toki's third-party login: QR, and the mini-program check in production
  tokiUsername?: string;
  tokiPassword?: string;
}

export class TokiAPI extends BaseAPI {
  private readonly merchantId: string;
  private readonly environment: 'production' | 'staging';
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

  // Logs in to Toki's third-party API (QR, and mini-program checks in production)
  async getHeaders() {
    if (!this.hasQrCredentials) {
      throw new Error(
        'Toki username and password are not set in the Toki payment settings',
      );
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

  async createInvoice(transaction: ITransactionDocument) {
    const transactionId = String(transaction._id);
    const description = transaction.description || 'Payment';

    // In production nothing can be confirmed without the login
    if (this.environment !== 'staging' && !this.hasQrCredentials) {
      throw new Error(
        'Toki username and password are not set in the Toki payment settings',
      );
    }

    // What the shop page passes to Toki's buy() inside the Toki app
    const result: TokiInvoiceResult = {
      miniProgram: {
        merchantId: this.merchantId,
        amount: transaction.amount,
        orderId: transactionId,
        description,
        callbackUrl: this.callbackUrl,
      },
    };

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

  // Toki's third-party payment-request status with the login token, for a QR's
  // requestId or a mini-program payment's transRequestId (the callback's
  // transactionID and the payment's transNumber work too)
  private async paymentStatus(requestId: string) {
    const response = await this.request({
      method: 'GET',
      path: `${PAYMENTS.toki.actions.checkInvoice}/status`,
      params: { requestId },
      headers: await this.getHeaders(),
    });

    const res = await readReply<TokiPaymentStatusData>(response);

    if (!res || res.error || res.code !== 200) {
      throw new Error(
        res?.error?.message ||
          `Failed to check Toki payment status (HTTP ${response.status})`,
      );
    }

    return res.data || {};
  }

  // Paid only when Toki says it is paid for this merchant and amount. The
  // reply names the merchant that created the payment, which for a
  // mini-program payment is the merchant passed to buy().
  async checkMiniProgramPayment(
    transaction: ITransactionDocument,
    { transRequestId, token }: MiniProgramPayment,
  ): Promise<MiniProgramCheck> {
    if (this.environment === 'staging') {
      return {
        status: await this.checkStagingMiniProgram(
          transaction,
          transRequestId,
          token,
        ),
      };
    }

    const data = await this.paymentStatus(transRequestId);

    if (!isTokiPaid(data.status)) {
      return { status: PAYMENT_STATUS.PENDING };
    }

    if (asText(data.merchantId) !== this.merchantId) {
      throw new Error('Toki payment merchant does not match');
    }

    if (asAmount(data.amount) !== Number(transaction.amount)) {
      throw new Error('Toki payment amount does not match');
    }

    // Claimed so the payment's other ids can't settle another order
    const transNumber = asText(data.transNumber);

    if (!transNumber) {
      throw new Error('Toki payment status has no transNumber');
    }

    return { status: PAYMENT_STATUS.PAID, transNumber };
  }

  // Staging: the mini-program doc's check, with the payer's token
  private async checkStagingMiniProgram(
    transaction: ITransactionDocument,
    transRequestId: string,
    token?: string,
  ) {
    if (!token) {
      throw new Error('The Toki callback has no token');
    }

    const url = `${PAYMENTS.toki.miniProgramStagingUrl}/jump/v1/shoppy/transaction-status`;

    const response = await fetch(
      `${url}?transRequestId=${encodeURIComponent(transRequestId)}`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          authorization: `bearer ${token}`,
          im_api_key: MINI_PROGRAM_API_KEY,
        },
      },
    );

    const res = await readReply<TokiMiniProgramStatusData>(response);
    const code = res?.statusCode ?? res?.code;

    if (!response.ok || !res || (code !== undefined && code !== 200)) {
      throw new Error(
        res?.message ||
          res?.error?.message ||
          `Toki transaction-status failed (HTTP ${response.status})`,
      );
    }

    const data: TokiMiniProgramStatusData = res.data || {};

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
    const data = await this.paymentStatus(requestId);
    const transNumber = asText(data.transNumber);

    if (isTokiPaid(data.status)) {
      return { status: PAYMENT_STATUS.PAID, transNumber };
    }

    switch (data.status) {
      case 'CANCELLED':
        return { status: PAYMENT_STATUS.CANCELLED };
      case 'EXPIRED':
        return { status: PAYMENT_STATUS.EXPIRED };
      default:
        return { status: PAYMENT_STATUS.PENDING };
    }
  }

  // The ids Toki answers to for this transaction's QR payment
  private qrIds(transaction: ITransactionDocument, requestId: string) {
    const qrTransactionId = asText(transaction.response?.transactionId);

    return qrTransactionId ? [requestId, qrTransactionId] : [requestId];
  }

  // A paid QR is claimed and bound to its order like a Toki-app payment, so
  // its ids can't be sent again as a Toki-app payment for another order, and
  // the order takes no second payment
  private async settleQr(
    transaction: ITransactionDocument,
    requestId: string,
    transNumber?: string,
  ) {
    if (!this.models) {
      console.warn('[TOKI][CHECK] No models; cannot settle', transaction._id);
      return PAYMENT_STATUS.PENDING;
    }

    const transactionId = String(transaction._id);

    await claimTokiPayment(
      this.models,
      transactionId,
      this.qrIds(transaction, requestId),
      transNumber,
    );

    await bindTokiPayment(this.models, transactionId, requestId, transNumber);

    return PAYMENT_STATUS.PAID;
  }

  // After a Toki-app payment settled the order: if its QR was paid too, the
  // payer paid twice. The QR's ids are claimed for this order, so they can't
  // pay another, and it is logged for a refund. Never fails the payment.
  async claimPaidQrToo(transaction: ITransactionDocument) {
    const requestId = asText(transaction.response?.requestId);

    if (!requestId || !this.hasQrCredentials || !this.models) {
      return;
    }

    const transactionId = String(transaction._id);

    try {
      const qr = await this.checkQr(requestId);

      if (qr.status !== PAYMENT_STATUS.PAID) {
        return;
      }

      await claimTokiPayment(
        this.models,
        transactionId,
        this.qrIds(transaction, requestId),
        qr.transNumber,
      );

      console.error(
        '[TOKI][SETTLE] Order paid twice, in the Toki app and by QR',
        {
          transactionId,
          requestId,
          transNumber: qr.transNumber,
        },
      );
    } catch (e) {
      console.error('[TOKI][SETTLE] Could not check the QR of a paid order', {
        transactionId,
        error: errorMessage(e),
      });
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
          const { status, transNumber } = await this.checkMiniProgramPayment(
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
              transNumber,
            );
            await this.claimPaidQrToo(transaction);

            return PAYMENT_STATUS.PAID;
          }
        } catch (e) {
          // Kept for after the QR check: a bad callback must not hide a QR
          miniProgramError = e;
        }
      }

      const requestId = asText(transaction.response?.requestId);
      if (requestId && this.hasQrCredentials) {
        const qr = await this.checkQr(requestId);

        if (qr.status === PAYMENT_STATUS.PAID) {
          return this.settleQr(transaction, requestId, qr.transNumber);
        }

        // While a Toki-app payment is unconfirmed, only a paid QR decides;
        // an expired QR must not end the re-checks
        if (!miniProgram) {
          return qr.status;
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

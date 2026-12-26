import type { PayerInstructions as ShownInstructions } from '@erxes/core-contract/paymentPayer';

/**
 * What the payer needs, as an invoice shows it. A gateway leaves out the
 * in-app pay call and the transfer when it has neither.
 */
type PayerInstructions = Omit<ShownInstructions, 'inApp' | 'bankTransfer'> &
  Partial<Pick<ShownInstructions, 'inApp' | 'bankTransfer'>>;

export interface CreateInvoiceInput {
  /** Our invoice id (sent as the merchant's reference). */
  invoiceId: string;
  /** In the currency's smallest unit (₮1,500 → 150000, $12.50 → 1250). */
  amount: number;
  /** ISO 4217; core only sends currencies the gateway takes (its definition's `payments.currencies`). */
  currency: string;
  description: string;
  /** Where the gateway's server tells us something happened (never trusted alone). */
  callbackUrl: string;
  /** Where a card page sends the payer when done: core checks, then sends them on. */
  returnUrl: string;
  /** The payer's phone: StorePay bills it; SocialPay sends the invoice to it. */
  payerPhone?: string;
  /** Prefilled on card pages (Stripe, PayPal). */
  payerEmail?: string;
}

export interface CreatedInvoice {
  gatewayInvoiceId: string;
  payment: PayerInstructions;
  /** What the gateway needs later (`check`, `refund`); kept with the invoice, never shown. */
  state?: Record<string, unknown>;
}

export interface PaymentCheck {
  /** Paid at least the invoice amount. */
  paid: boolean;
  /** What the gateway says was paid, in the smallest unit. */
  paidAmount: number;
  /** The gateway's payment id (needed to refund it), when paid. */
  paymentId: string | null;
  /**
   * Every payment that could be this invoice's, oldest first, when the gateway
   * can't tell (several matching transfers on a bank statement): core settles
   * it with the first no other invoice was settled with, instead of `paymentId`.
   */
  paymentIds?: string[];
}

export interface GatewayInvoice {
  gatewayInvoiceId: string;
  amount: number;
  state: Record<string, unknown>;
  /** Cancelled in core: `check` finds a payment already taken, and takes none itself. */
  cancelled?: boolean;
}

export interface RefundInput {
  paymentId: string;
  amount: number;
  note: string;
  callbackUrl?: string;
  state: Record<string, unknown>;
  /** The same for a retry of the same refund (invoice and dedupe key), for the gateway's idempotency key. */
  requestId?: string;
}

/**
 * The gateway's id for the refund, when it gives one. `pending`: the gateway took the refund but
 * hasn't finished it, so core asks `refundStatus` with its id until it has.
 */
export type RefundResult =
  | { refundId: string | null; pending?: false }
  | { refundId: string; pending: true };

export type RefundStatus = 'pending' | 'succeeded' | 'failed';

export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'GatewayError';
  }
}

export interface ClientOptions {
  /** Caches the gateway's access token under this key (the connection id). */
  cacheKey?: string;
  fetch?: typeof globalThis.fetch;
  baseUrl?: string;
}

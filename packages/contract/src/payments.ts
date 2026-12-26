import { GATEWAY_REFUND_KINDS } from '@erxes/core-db/enums';
import { organizations, paymentInvoices } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { COMMON_ERRORS, ERRORS } from './errors';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { InvoiceStatus } from './values';
import { CursorQuery, cursorPageOf, Id, isoDate, listOf } from './common';
import { InvoiceLine } from './invoiceLines';
import { IntegrationConnection } from './integrations';
import { InvoiceRequest, RecordedPayment } from './paymentInputs';
import { MethodShare } from './paymentMethods';
import { PayerInstructions } from './paymentPayer';
import { Refund, RefundRequest, SettleRefund } from './paymentRefunds';

export { Refund, RefundRequest, SettleRefund } from './paymentRefunds';

// The inputs live in ./paymentInputs; this module keeps giving them to those who import them
// from `@erxes/core-contract/payments`.
export { InvoiceFields, InvoiceMetadata, InvoiceRequest, RecordedPayment } from './paymentInputs';

const int = () => z.int();

export const Invoice = createSelectSchema(paymentInvoices, {
  id: Id,
  gatewayId: () => Id.nullable(),
  ebarimtId: () => Id.nullable(),
  amount: int,
  metadata: z.record(z.string(), z.unknown()),
  lines: z.array(InvoiceLine),
  methodSplit: () => z.array(MethodShare),
  pointsAmount: int,
  taxBuyer: () => z.object({ companyNo: z.string().optional(), consumerNo: z.string().optional() }),
  paidAmount: int,
  refundedAmount: int,
  payment: PayerInstructions,
  expiresAt: isoDate,
  paidAt: isoDate,
  createdAt: isoDate,
})
  .pick({
    id: true,
    /** Null when the payment was recorded as taken outside a gateway (`method`). */
    gatewayId: true,
    /**
     * `gateway`, or `cash`, `card` or `transfer` for a payment recorded by hand (`recordPayment`),
     * or `points` when loyalty points paid all of it.
     */
    method: true,
    /** What each method paid when a recorded payment used several; null: all of it was `method`. */
    methodSplit: true,
    /**
     * What loyalty points paid of `amount`, in money (the caller spent them with `loyalty.spend`);
     * the gateway or the recorded methods took the rest. Null: no points, or the payer paid after
     * the invoice was cancelled or expired, when the caller had given them back.
     */
    pointsAmount: true,
    source: true,
    /** In the currency's smallest unit: $12.50 → 1250, ₮1,500 → 150000, ¥500 → 500 (`currencyDigits`). */
    amount: true,
    /** ISO 4217. */
    currency: true,
    description: true,
    /** The caller's record it is for (`order` and its id). */
    referenceType: true,
    referenceId: true,
    referenceNumber: true,
    status: true,
    metadata: true,
    lines: true,
    /** Who its tax receipt is for (eBarimt); null: a person. */
    taxBuyer: true,
    /** Whether it gets a tax receipt (eBarimt) once paid. */
    taxReceipt: true,
    /** The eBarimt config that issues its receipt; null: the organisation's default. */
    ebarimtId: true,
    /**
     * What was paid (what the gateway says, with `pointsAmount`), and how much of it was given
     * back, money and points alike.
     */
    paidAmount: true,
    refundedAmount: true,
    /** For the payer: QR (text and PNG data), a short link, bank app links. */
    payment: true,
    expiresAt: true,
    paidAt: true,
    createdAt: true,
  })
  .extend({
    /** The gateway's kind, joined in the query; null without a gateway. */
    gatewayKind: z.string().nullable(),
    /** What can still be refunded, and how the gateway refunds (`full`: only the whole payment). */
    refundable: z.object({ amount: z.int(), gateway: z.enum(GATEWAY_REFUND_KINDS) }),
  });

export type Invoice = z.infer<typeof Invoice>;

export const PaymentSettings = createSelectSchema(organizations, {
  defaultGatewayId: () => Id.nullable(),
}).pick({ defaultGatewayId: true });

export type PaymentSettings = z.infer<typeof PaymentSettings>;

/**
 * Payments: an organisation's gateway connections (QPay, …) and invoices
 * made through them for plugins' records. Paid invoices publish
 * `core.payment.paid` (webhooks, automations, the plugin's own consumer).
 */
const {
  CURRENCY_NOT_SUPPORTED,
  EBARIMT_CONFIG_OFF,
  GATEWAY_REFUSED,
  INVALID_PRODUCT,
  INVALID_SUBDOMAIN,
  LIMIT_EXCEEDED,
  LINES_MISMATCH,
  NOTHING_TO_RETRY,
  NOT_PENDING,
  NOT_REFUNDABLE,
  NOT_TEST,
  NO_GATEWAY,
  PARTIAL_NOT_SUPPORTED,
  SPLIT_MISMATCH,
  SUBJECT_REQUIRED,
} = ERRORS;

/** What these procedures answer with besides the common errors. */
const base = oc.errors({
  ...COMMON_ERRORS,
  CURRENCY_NOT_SUPPORTED,
  EBARIMT_CONFIG_OFF,
  GATEWAY_REFUSED,
  INVALID_PRODUCT,
  INVALID_SUBDOMAIN,
  LIMIT_EXCEEDED,
  LINES_MISMATCH,
  NOTHING_TO_RETRY,
  NOT_PENDING,
  NOT_REFUNDABLE,
  NOT_TEST,
  NO_GATEWAY,
  PARTIAL_NOT_SUPPORTED,
  SPLIT_MISMATCH,
  SUBJECT_REQUIRED,
});

/**
 * A connected gateway with its service: `integrationName` is what payers know it as (`QPay`),
 * `pays` how they pay (`bank-qr`, `card`, `installments`), next to the connection's own `name`.
 */
export const PaymentGateway = IntegrationConnection.extend({
  integrationName: z.string(),
  pays: z.string(),
});

export type PaymentGateway = z.infer<typeof PaymentGateway>;

export const paymentsContract = {
  gateways: base
    .route({
      method: 'GET',
      path: '/payments/gateways',
      summary: 'List payment gateways',
      description:
        'The payment gateways connected on Settings › Integrations (plugins: payments:read), so a plugin can pick one as `gatewayId`',
    })
    .output(listOf(PaymentGateway)),
  createInvoice: base
    .route({
      method: 'POST',
      path: '/payments/invoices',
      successStatus: 201,
      summary: 'Create an invoice',
      description:
        "An invoice at a gateway for a record (plugins: payments:write), in the organisation's currency unless `currency` says otherwise; without `gatewayId`, the organisation's default gateway, else the oldest active one that takes the currency. 400 CURRENCY_NOT_SUPPORTED when the gateway doesn't take it. With `lines`, their amounts add up to `amount`: 400 LINES_MISMATCH, INVALID_PRODUCT. 400 EBARIMT_CONFIG_OFF when `ebarimtId` names a config that is turned off and the invoice gets a receipt from it. With `pointsAmount`, less than `amount`, the gateway takes the rest: the caller spent those points first (`loyalty.spend`) and reverses the spend when the invoice is cancelled or expires. Paid at the gateway after that, it books the money alone: `paidAmount` is what the gateway took, `pointsAmount` is null, and `core.payment.paid` says `settledFrom` cancelled or expired. Spend the points again with a new key (the old one answers the reversed spend) or refund the money",
    })
    .input(InvoiceRequest)
    .output(Invoice),
  recordPayment: base
    .route({
      method: 'POST',
      path: '/payments/invoices/recorded',
      successStatus: 201,
      summary: 'Record an outside payment',
      description:
        'Record a payment taken outside a gateway (cash, a card terminal, a bank transfer) as a paid invoice (plugins: payments:write). It publishes core.payment.paid, so eBarimt issues its receipt; refunds are recorded by hand. `pointsAmount` is what loyalty points the caller spent first (`loyalty.spend`) paid of it; the method, or the split, took the rest, and when points paid all of it the method is `points`. 400 LINES_MISMATCH, INVALID_PRODUCT, SPLIT_MISMATCH; 400 EBARIMT_CONFIG_OFF when `ebarimtId` names a config that is turned off and the payment gets a receipt from it',
    })
    .input(RecordedPayment)
    .output(Invoice),
  getInvoice: base
    .route({
      method: 'GET',
      path: '/payments/invoices/{id}',
      summary: 'Get an invoice',
      description: 'An invoice; a pending one is checked with the gateway',
    })
    .input(z.object({ id: Id }))
    .output(Invoice),
  cancelInvoice: base
    .route({
      method: 'POST',
      path: '/payments/invoices/{id}/cancel',
      summary: 'Cancel an invoice',
      description:
        'Cancel a pending gateway invoice; the gateway is told, and its failure is only logged. 409 NOT_PENDING once it is paid or cancelled',
    })
    .input(z.object({ id: Id }))
    .output(Invoice),
  refund: base
    .route({
      method: 'POST',
      path: '/payments/invoices/{id}/refunds',
      successStatus: 201,
      summary: 'Refund an invoice',
      description:
        'Give money back for a paid invoice (all the money that is left unless `amount`). Through the gateway, or `manual` to record a refund made outside erxes. `pointsAmount` is the money worth of the points it gives back, up to what points paid and was not given back yet (409 NOT_REFUNDABLE past it); `refundedAmount` counts both, and the receipt is restated: with `lines`, what the customer still keeps, it lists only those. Points alone (`amount` 0) are recorded without the gateway. Refund first, then give the points back with `loyalty.reverse` once the refund succeeded: a refused refund is kept as failed and records neither part, and its `dedupeKey` answers it again, so a retry takes a new one. One the gateway has not finished, or gave no clear answer about, is `pending`: its amount is held until then, and `core.payment.refunded` follows once it succeeded. 409 NOT_REFUNDABLE / PARTIAL_NOT_SUPPORTED',
    })
    .input(RefundRequest)
    .output(z.object({ refund: Refund, invoice: Invoice })),
  refunds: base
    .route({
      method: 'GET',
      path: '/payments/invoices/{id}/refunds',
      summary: 'List refunds',
      description: "The invoice's refunds, oldest first",
    })
    .input(z.object({ id: Id }))
    .output(listOf(Refund)),
  settleRefund: base
    .route({
      method: 'POST',
      path: '/payments/refunds/{id}/settle',
      summary: 'Settle a refund',
      description:
        'Say how a refund ended that the gateway gave no clear answer about (a timeout, a server error), after looking in its own dashboard. `succeeded` books it on the invoice and publishes `core.payment.refunded`; `failed` lets its amount be refunded again. 409 NOT_PENDING once it has ended, or while the gateway is still working on it',
    })
    .input(SettleRefund)
    .output(Refund),
  settings: base
    .route({
      method: 'GET',
      path: '/payments/settings',
      summary: 'Get the default gateway',
      description:
        'The organisation’s default gateway, which an invoice goes through unless it names one; null: the oldest active one that takes its currency',
    })
    .output(PaymentSettings),
  saveSettings: base
    .route({
      method: 'PUT',
      path: '/payments/settings',
      summary: 'Set the default gateway',
      description:
        'Set or clear the default gateway, for every invoice of the organisation. 400 NO_GATEWAY when it is not an active gateway here',
    })
    .input(z.object({ defaultGatewayId: Id.nullable() }))
    .output(PaymentSettings),
  invoices: base
    .route({
      method: 'GET',
      path: '/payments/invoices',
      summary: 'List invoices',
      description: 'Invoices, newest first',
    })
    .input(
      CursorQuery.extend({
        status: InvoiceStatus.optional(),
        source: z.string().max(40).optional(),
        referenceId: z.string().max(100).optional(),
      }),
    )
    .output(cursorPageOf(Invoice)),
  payTestInvoice: base
    .route({
      method: 'POST',
      path: '/payments/invoices/{id}/test-pay',
      summary: 'Pay a test invoice',
      description: 'Pay an invoice of the test gateway (development)',
    })
    .input(z.object({ id: Id }))
    .output(Invoice),
  quickQrDistricts: base
    .route({
      method: 'GET',
      path: '/payments/quickqr/districts/{city}',
      summary: 'List QuickQR districts',
      description:
        "QPay QuickQR's districts of a city or aimag (by code), for a merchant's address",
    })
    .input(
      z.object({
        city: z
          .string()
          .trim()
          .regex(/^\d{1,10}$/),
      }),
    )
    .output(listOf(z.object({ code: z.string(), name: z.string() }))),
};

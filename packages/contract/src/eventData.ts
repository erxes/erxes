import {
  BROADCAST_CHANNELS,
  type CORE_PICK_LISTS,
  CUSTOMER_LOGIN_KINDS,
  EBARIMT_BUYER_TYPES,
  INTEGRATION_CONNECTION_STATUSES,
  LEAD_EVENTS,
  LEAD_STAGE_KINDS,
  PAYMENT_METHODS,
  PRODUCT_KINDS,
  PRODUCT_STATUSES,
  REFUND_METHODS,
  SETTLEABLE_STATUSES,
  SUPPRESSION_REASONS,
} from '@erxes/core-db/enums';
import { z } from 'zod';
import { InvoiceLine } from './invoiceLines';
import { MethodShare } from './paymentMethods';

const text = (title: string) => z.string().meta({ title });

const maybeText = (title: string) => z.string().nullable().meta({ title });

type PickList = (typeof CORE_PICK_LISTS)[number];

const picked = (title: string, pickFrom: PickList) => z.string().meta({ title, pickFrom });

const maybePicked = (title: string, pickFrom: PickList) =>
  z.string().nullable().meta({ title, pickFrom });

const choice = <const T extends readonly [string, ...string[]]>(title: string, values: T) =>
  z.enum(values).meta({ title });

const number = (title: string) => z.number().meta({ title });

const money = (title: string, currencyField: string) =>
  z.number().meta({ title, money: { currencyField } });

const maybeMoney = (title: string, currencyField: string) =>
  z.number().nullable().meta({ title, money: { currencyField } });

const fixedMoney = (title: string, currency: string) =>
  z.number().meta({ title, money: { currency } });

const ids = (title: string, fieldType: 'list' | 'tags' = 'list') =>
  z.array(z.string()).meta({ title, fieldType });

const member = (title: string) => z.string().nullable().meta({ title, fieldType: 'member' });

const Stage = (title: string) =>
  z
    .object({
      id: picked(`${title} stage id`, 'lead_stage'),
      name: text(`${title} stage`),
      kind: choice(`${title} stage kind`, LEAD_STAGE_KINDS),
      color: maybeText(`${title} stage color`),
    })
    .nullable();

const InvoiceLineEvent = InvoiceLine.extend({
  name: InvoiceLine.shape.name.meta({ title: 'Product' }),
  quantity: InvoiceLine.shape.quantity.meta({ title: 'Quantity' }),
  unitPrice: InvoiceLine.shape.unitPrice.meta({
    title: 'Unit price',
    money: { currencyField: 'currency' },
  }),
  amount: InvoiceLine.shape.amount.meta({
    title: 'Amount',
    money: { currencyField: 'currency' },
  }),
});

const MethodShareEvent = MethodShare.extend({
  method: MethodShare.shape.method.meta({ title: 'Method' }),
  amount: MethodShare.shape.amount.meta({
    title: 'Amount',
    money: { currencyField: 'currency' },
  }),
});

const InvoicePayload = z.object({
  invoiceId: text('Invoice'),
  amount: money('Amount', 'currency'),
  currency: text('Currency'),
  method: choice('Method', PAYMENT_METHODS),
  // A recorded payment taken with several methods: each one's share (`method` is the largest).
  methodSplit: z.array(MethodShareEvent).nullable().meta({ title: 'Method split' }),
  source: picked('Created by', 'plugin'),
  referenceType: text('For (record type)'),
  referenceId: text('For (record id)'),
  metadata: z.record(z.string(), z.unknown()),
  lines: z.array(InvoiceLineEvent).meta({ title: 'Lines' }),
  // What loyalty points paid of `amount`, in money (the caller spent them first); null: none.
  pointsAmount: maybeMoney('Paid with points', 'currency'),
});

export const INVOICE_DATA = { record: 'Invoice', payload: InvoicePayload } as const;

export const INVOICE_PAID_DATA = {
  record: 'Invoice',
  payload: InvoicePayload.extend({
    paidAmount: money('Paid amount', 'currency'),
    gateway: maybePicked('Paid through', 'integration'),
    // The invoice's status when the payment came: `pending`, or `cancelled` or `expired` when the
    // payer paid after it ended. By then the caller had given the points back, so `paidAmount` is
    // the gateway's money alone and `pointsAmount` is null. Null: recorded as paid
    // (`recordPayment`).
    settledFrom: z.enum(SETTLEABLE_STATUSES).nullable().meta({ title: 'Paid while' }),
  }),
} as const;

export const INVOICE_REFUNDED_DATA = {
  record: 'Invoice',
  payload: InvoicePayload.extend({
    refundId: text('Refund'),
    // The money this refund sent back; what it gave back in points is `refundPointsAmount`, and
    // `refundedAmount` counts both.
    refundAmount: money('Refunded now', 'currency'),
    refundPointsAmount: maybeMoney('Refunded now in points', 'currency'),
    refundedAmount: money('Refunded in all', 'currency'),
    full: z.boolean().meta({ title: 'Refunded in full' }),
    method: choice('Refunded through', REFUND_METHODS),
  }),
} as const;

export const RECEIPT_DATA = {
  record: 'eBarimt receipt',
  payload: z.object({
    receiptId: text('Receipt'),
    invoiceId: text('Invoice'),
    billId: maybeText('Bill id'),
    billDate: z.string().nullable().meta({ title: 'Bill date', fieldType: 'date' }),
    lottery: maybeText('Lottery number'),
    buyerType: choice('Buyer type', EBARIMT_BUYER_TYPES),
    customerTin: maybeText('Buyer TIN'),
    customerName: maybeText('Buyer name'),
    totalAmount: fixedMoney('Total', 'MNT'),
    totalVat: fixedMoney('VAT', 'MNT'),
    totalCityTax: fixedMoney('City tax', 'MNT'),
    previousId: maybeText('Replaces receipt'),
    source: picked('Invoice created by', 'plugin'),
    referenceType: text('For (record type)'),
    referenceId: text('For (record id)'),
  }),
} as const;

export const NOTE_DATA = {
  record: 'Note',
  payload: z.object({
    noteId: text('Note'),
    body: text('Text'),
    authorId: z.string().meta({ title: 'Written by', fieldType: 'member' }),
  }),
} as const;

export const SUPPRESSION_DATA = {
  record: 'Suppressed address',
  payload: z.object({
    address: text('Address'),
    channel: choice('Channel', BROADCAST_CHANNELS),
    reason: choice('Reason', SUPPRESSION_REASONS),
    detail: maybeText('Detail'),
    broadcastId: maybeText('Broadcast'),
    customerId: z.string().nullable().meta({ title: 'Customer', refersTo: 'customer' }),
  }),
} as const;

export const AUTOMATION_FAILED_DATA = {
  record: 'Automation',
  payload: z.object({
    automationId: text('Automation'),
    automationName: text('Automation name'),
    runId: text('Run'),
    stepId: maybeText('Failed step'),
    error: text('Error'),
    recordType: maybeText('About (record type)'),
    recordId: maybeText('About (record id)'),
  }),
} as const;

export const APP_TRIGGER_FAILED_DATA = {
  record: 'App connection',
  payload: z.object({
    app: picked('App', 'integration'),
    connectionId: text('Connection'),
    triggers: z.array(z.string()).meta({ title: 'Triggers' }),
    error: text('Error'),
  }),
} as const;

export const INTEGRATION_CHANGED_DATA = {
  record: 'App connection',
  payload: z.object({
    key: picked('Integration', 'integration'),
    connectionId: text('Connection'),
    change: choice('Change', ['connected', ...INTEGRATION_CONNECTION_STATUSES, 'removed']),
  }),
} as const;

export const PRODUCT_DATA = {
  record: 'Product',
  payload: z.object({
    productId: text('Product'),
    name: text('Name'),
    code: maybeText('Code'),
    /** The first of `barcodes`. */
    barcode: maybeText('Barcode'),
    barcodes: z.array(z.string()).meta({ title: 'Barcodes' }),
    kind: choice('Kind', PRODUCT_KINDS),
    status: choice('Status', PRODUCT_STATUSES),
    categoryId: maybePicked('Category', 'category'),
    unit: text('Unit'),
    price: money('Price', 'currency'),
    currency: text('Currency'),
    changed: z.array(z.string()).meta({ title: 'Changed fields' }),
  }),
} as const;

/** One place's stock changed: a document's moves (`docType`, `docId`) or a plugin's direct write. */
export const STOCK_DATA = {
  record: 'Stock',
  payload: z.object({
    productIds: z.array(z.string()).meta({ title: 'Products', pickFrom: 'product' }),
    branchId: maybePicked('Branch', 'branch'),
    departmentId: maybePicked('Department', 'department'),
    source: picked('Plugin', 'plugin'),
    docType: maybeText('Document type'),
    docId: maybeText('Document'),
  }),
} as const;

export const CONTACT_CREATED_DATA = {
  payload: z.object({ label: text('Name'), ownerId: member('Owner') }),
} as const;

export const CONTACT_UPDATED_DATA = {
  payload: z.object({ changes: z.record(z.string(), z.unknown()) }),
} as const;

export const CONTACT_DELETED_DATA = {
  payload: z.object({ label: text('Name') }),
  subjectGone: true,
} as const;

export const CONTACT_MERGED_DATA = { payload: z.object({ mergedIds: ids('Merged ids') }) } as const;

export const CONTACT_TAGGED_DATA = {
  payload: z.object({ added: ids('Tags added', 'tags'), removed: ids('Tags removed', 'tags') }),
} as const;

export const COMPANY_LINK_DATA = {
  payload: z.object({
    customerId: z.string().meta({ title: 'Customer', refersTo: 'customer' }),
    companyId: z.string().meta({ title: 'Company', refersTo: 'company' }),
  }),
} as const;

export const SIGN_IN_DATA = {
  payload: z.object({
    kind: choice('Signed in with', CUSTOMER_LOGIN_KINDS),
    portalId: picked('Portal', 'portal'),
  }),
} as const;

export const WROTE_IN_DATA = {
  payload: z.object({
    portalId: picked('Portal', 'portal'),
    subject: text('Subject'),
    message: text('Message'),
    phone: maybeText('Phone'),
  }),
} as const;

export const LEAD_DATA = {
  payload: z.object({
    event: choice('Change', LEAD_EVENTS),
    from: Stage('From'),
    to: Stage('To'),
    reason: maybeText('Reason'),
  }),
} as const;

export const DATE_TRIGGER_DATA = z.object({
  field: text('Date field'),
  date: z.string().nullable().meta({ title: 'Date', fieldType: 'date' }),
  day: z.string().meta({ title: 'Today', fieldType: 'date' }),
  offsetDays: number('Days from the date'),
});

export const SCHEDULE_TRIGGER_DATA = z.object({ every: text('Repeats') });

import {
  MSD_ORDER_STATUSES,
  MSD_SYNC_ACTIONS,
  MSD_SYNC_KINDS,
} from '@erxes/core-db/integrationEnums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { asksFirst, CursorQuery, cursorPageOf, Id, isoDate } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

const base = oc.errors({
  ...COMMON_ERRORS,
  NOT_CONNECTED: ERRORS.NOT_CONNECTED,
  GATEWAY_REFUSED: ERRORS.GATEWAY_REFUSED,
  NOT_FAILED: ERRORS.NOT_FAILED,
});

/** What is compared with Microsoft Dynamics: items, item categories, sales prices, customers. */
export const MsdSyncKind = z.enum(MSD_SYNC_KINDS);

/** What a sync does to the rows picked: make them in erxes, change them, or take them away. */
export const MsdSyncAction = z.enum(MSD_SYNC_ACTIONS);

export const MsdOrderStatus = z.enum(MSD_ORDER_STATUSES);

/** A value shown in a check's row. */
const MsdValue = z.union([z.string(), z.number(), z.null()]);

/** One thing a check found: by its code, as Microsoft Dynamics has it and as erxes has it. */
export const MsdCheckRow = z.object({
  code: z.string(),
  name: z.string(),
  /** The erxes record, when there is one. */
  id: Id.nullable(),
  msd: z.record(z.string(), MsdValue).nullable(),
  erxes: z.record(z.string(), MsdValue).nullable(),
});

export const MsdCheck = z.object({
  /** In Microsoft Dynamics, not in erxes. */
  create: z.array(MsdCheckRow),
  /** In both, different. */
  update: z.array(MsdCheckRow),
  /** In erxes, no longer in Microsoft Dynamics. */
  delete: z.array(MsdCheckRow),
  /** In both, the same. */
  matched: z.int().nonnegative(),
});

export const MsdSyncResult = z.object({
  done: z.int().nonnegative(),
  failed: z.array(z.object({ code: z.string(), error: z.string() })),
});

/** A paid invoice's sales order in Microsoft Dynamics. */
export const MsdOrder = z.object({
  id: Id,
  invoiceId: Id,
  referenceType: z.string().nullable(),
  referenceId: z.string().nullable(),
  amount: z.int(),
  currency: z.string(),
  paidAt: isoDate().nullable(),
  /** A send cut off midway (a restart) reads as `failed`. */
  status: MsdOrderStatus,
  orderNo: z.string().nullable(),
  error: z.string().nullable(),
  /** Failed or cut off after it was sent, with no answer: it may exist in Microsoft Dynamics. */
  mayExist: z.boolean(),
  sentAt: isoDate().nullable(),
  createdAt: isoDate(),
});

/** A sync someone ran from the check pages. */
export const MsdSyncLog = z.object({
  id: Id,
  kind: MsdSyncKind,
  action: MsdSyncAction,
  done: z.int().nonnegative(),
  failed: z.array(z.object({ code: z.string(), error: z.string() })),
  memberName: z.string().nullable(),
  createdAt: isoDate(),
});

/**
 * Microsoft Dynamics (Settings › Integrations): its items, item categories,
 * sales prices and customers compared with erxes and synced row by row, as
 * 3.x's check pages did; and the sales orders paid invoices became there.
 */
/**
 * What each kind can do: prices only change products, customers are never
 * removed from Microsoft Dynamics' side.
 */
export const MSD_SYNC_ACTIONS_OF: Record<MsdSyncKind, readonly MsdSyncAction[]> = {
  products: ['create', 'update', 'delete'],
  categories: ['create', 'update', 'delete'],
  prices: ['update'],
  customers: ['create', 'update'],
};

export const msdynamicsContract = {
  check: base
    .route({
      method: 'POST',
      path: '/msdynamics/{kind}/check',
      summary: 'Compare with Microsoft Dynamics',
      description:
        'Read the connection’s page for `kind` now and compare it with erxes by code: what to create, update and delete here, and how many match. Prices compare products’ prices with the sales prices by the price priority. Customers make no delete rows. 409 NOT_CONNECTED without a connection that names the page, 400 GATEWAY_REFUSED when Microsoft Dynamics refuses',
    })
    .input(z.object({ kind: MsdSyncKind }))
    .output(MsdCheck),
  sync: base
    .route({
      method: 'POST',
      path: '/msdynamics/{kind}/sync',
      summary: 'Sync from Microsoft Dynamics',
      description:
        'Check again and do `action` for the rows of `codes` it still finds: create or update them in erxes from Microsoft Dynamics, or delete them (archive products, remove categories). Each row on its own: one that fails is in `failed` and the rest go on. The sync is kept in the history. Prices only update and customers are never deleted: 400 INVALID_INPUT otherwise. 409 NOT_CONNECTED, 400 GATEWAY_REFUSED',
      spec: asksFirst('permanent'),
    })
    .input(
      z
        .object({
          kind: MsdSyncKind,
          action: MsdSyncAction,
          codes: z.array(z.string().min(1).max(200)).min(1).max(2000),
        })
        .refine((input) => MSD_SYNC_ACTIONS_OF[input.kind].includes(input.action), {
          path: ['action'],
          message: 'This kind does not have this action',
        }),
    )
    .output(MsdSyncResult),
  orders: base
    .route({
      method: 'GET',
      path: '/msdynamics/orders',
      summary: 'List Microsoft Dynamics sales orders',
      description:
        'The sales orders paid invoices became in Microsoft Dynamics, newest first: sent, being sent, or failed with why',
    })
    .input(CursorQuery.extend({ status: MsdOrderStatus.optional() }))
    .output(cursorPageOf(MsdOrder)),
  resendOrder: base
    .route({
      method: 'POST',
      path: '/msdynamics/orders/{invoiceId}/resend',
      summary: 'Send a failed sales order again',
      description:
        'Queue a failed order to be sent again. An order sent without an answer (`mayExist`) may already be in Microsoft Dynamics: it goes again only with `confirmed`, once someone has looked there. 409 NOT_FAILED when it is not failed, Microsoft Dynamics made it (finish its lines there), or it may exist and `confirmed` is missing',
      spec: asksFirst('outside'),
    })
    .input(z.object({ invoiceId: Id, confirmed: z.boolean().optional() }))
    .output(MsdOrder),
  history: base
    .route({
      method: 'GET',
      path: '/msdynamics/history',
      summary: 'List Microsoft Dynamics syncs',
      description: 'The syncs run from the check pages, newest first, with what failed',
    })
    .input(CursorQuery.extend({ kind: MsdSyncKind.optional() }))
    .output(cursorPageOf(MsdSyncLog)),
};

export type MsdSyncKind = z.infer<typeof MsdSyncKind>;

export type MsdSyncAction = z.infer<typeof MsdSyncAction>;

export type MsdCheckRow = z.infer<typeof MsdCheckRow>;

export type MsdOrder = z.infer<typeof MsdOrder>;

export type MsdCheck = z.infer<typeof MsdCheck>;

export type MsdSyncLog = z.infer<typeof MsdSyncLog>;

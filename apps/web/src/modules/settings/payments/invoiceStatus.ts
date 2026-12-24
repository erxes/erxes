import type { Invoice, Refund } from '@erxes/core-contract';

/** The badge for each invoice status. */
export const STATUS_BADGE = {
  pending: 'warning',
  paid: 'success',
  refunded: 'secondary',
  cancelled: 'secondary',
  expired: 'secondary',
  failed: 'destructive',
} as const satisfies Record<Invoice['status'], string>;

/** The badge for each refund status. */
export const REFUND_BADGE = {
  pending: 'warning',
  succeeded: 'success',
  failed: 'destructive',
} as const satisfies Record<Refund['status'], string>;

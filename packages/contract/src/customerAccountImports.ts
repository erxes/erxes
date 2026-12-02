import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id } from './common';
import { addressWith } from './customerAuthShapes';
import { COMMON_ERRORS, ERRORS } from './errors';
import { CustomerAccount } from './portals';

const { UNKNOWN_PORTAL, OWNER_ONLY } = ERRORS;

const base = oc.errors({ ...COMMON_ERRORS, UNKNOWN_PORTAL, OWNER_ONLY });

/**
 * Old erxes' password hash: bcrypt of the password's SHA-256, which sign-in checks. Only that
 * format and a cost of 4 to 12, so an import can't store a hash that never matches or one that
 * costs every sign-in attempt too much. The password itself never travels.
 */
export const PasswordHash = z
  .string()
  .regex(/^\$2[ab]\$(0[4-9]|1[0-2])\$[./A-Za-z0-9]{53}$/, 'Not an old erxes password hash');

/** A customer's account on a portal, brought over from old erxes with its password. */
export const ImportedCustomerAccount = z.object({
  customerId: Id,
  portalId: Id,
  /** Its old erxes `_id`, kept so references to it still resolve. */
  id: Id.optional(),
  createdAt: z.iso.datetime(),
  lastSignedInAt: z.iso.datetime().optional(),
  /** Kept as stored there, so the customer signs in with the same password. */
  passwordHash: PasswordHash.optional(),
  /** The emails and phones it signs in with; old erxes proved them. */
  logins: z.array(addressWith({})).min(1).max(20),
});

export type ImportedCustomerAccount = z.infer<typeof ImportedCustomerAccount>;

/** The account import route, kept apart from `customerAccountsContract` for its size. */
export const customerAccountImportRoutes = {
  import: base
    .route({
      method: 'POST',
      path: '/customers/{customerId}/accounts/imported',
      successStatus: 201,
      summary: 'Import an old portal account',
      description:
        "Bring a customer's portal account over from old erxes with its logins and password hash, so they sign in as before. Owners only: the logins become verified sign-in addresses (403 OWNER_ONLY). Nothing is sent to the customer. Retry-safe: an account the customer already has on the portal gets the missing logins, and a password only when it has none. 409 TAKEN when a login belongs to another account or the id to another record",
    })
    .input(ImportedCustomerAccount)
    .output(CustomerAccount),
};

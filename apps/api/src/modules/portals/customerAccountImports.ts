import type { ImportedCustomerAccount } from '@erxes/core-contract';
import { caller, customerAccounts, customers, type Db, newId, portals } from '@erxes/core-db';
import { and, eq, isNull } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { inOrder } from '~/lib/sequence';
import { recordAudit } from '~/modules/audit/audit.service';
import { type Address, addressOf } from '~/modules/customerAuth/customerCodes';
import { addLogin, findLogin, lockLogin } from '~/modules/customerAuth/customerLogins';
import { unknownPortal } from '~/modules/customerAuth/customerPortals';
import { accountRows } from './portals.service';

/** Each address once, normalised, in a fixed order so concurrent imports lock alike. */
const addressesOf = (logins: ImportedCustomerAccount['logins']) => {
  const seen = new Map<string, Address>();

  for (const login of logins) {
    const address = addressOf(login);

    seen.set(`${address.kind}:${address.value}`, address);
  }

  return [...seen.entries()]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([, address]) => address);
};

const accountOf = (client: Db, portalId: string, customerId: string) =>
  client
    .select()
    .from(customerAccounts)
    .where(
      and(eq(customerAccounts.portalId, portalId), eq(customerAccounts.customerId, customerId)),
    )
    .then(([row]) => row);

const idTaken = (client: Db, id: string) =>
  client
    .select({ id: customerAccounts.id })
    .from(customerAccounts)
    .where(eq(customerAccounts.id, id))
    .then((rows) => rows.length > 0);

/**
 * Keeps a customer's portal account from old erxes: its id, times, password hash and proven
 * emails and phones, so they sign in as before. Nothing is sent to them. Retry-safe: an account
 * already there gets the missing logins, and the password only when it has none.
 */
export const importCustomerAccount = async (client: Db, input: ImportedCustomerAccount) => {
  // The logins become verified sign-in addresses, so whoever imports could sign in as the
  // customer with an address they hold: an owner only, as with plugins and support access.
  if (caller('user').role !== 'owner') {
    throw fail('OWNER_ONLY', 'Only an owner can import portal accounts');
  }

  const [portal] = await client
    .select({ id: portals.id })
    .from(portals)
    .where(eq(portals.id, input.portalId));

  if (!portal) throw unknownPortal();

  const [customer] = await client
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.id, input.customerId));

  if (!customer) throw notFound('Customer');

  const addresses = addressesOf(input.logins);

  // In one order, so two imports never wait on each other.
  await inOrder(addresses, (address) => lockLogin(client, portal.id, address));

  const [created] = await client
    .insert(customerAccounts)
    .values({
      id: input.id ?? newId(),
      portalId: portal.id,
      customerId: customer.id,
      passwordHash: input.passwordHash ?? null,
      createdAt: new Date(input.createdAt),
      lastSignedInAt: input.lastSignedInAt ? new Date(input.lastSignedInAt) : null,
    })
    .onConflictDoNothing()
    .returning();

  const account = created ?? (await accountOf(client, portal.id, customer.id));

  // Its kept id belongs to another account.
  if (!account || (input.id && account.id !== input.id && (await idTaken(client, input.id))))
    throw fail('TAKEN', `Another account already has the id ${input.id}`, {
      field: 'id',
      id: input.id,
    });

  // Only while it has none, so a password set meanwhile stays.
  const passwordSet =
    !created && input.passwordHash
      ? await client
          .update(customerAccounts)
          .set({ passwordHash: input.passwordHash })
          .where(and(eq(customerAccounts.id, account.id), isNull(customerAccounts.passwordHash)))
          .returning({ id: customerAccounts.id })
          .then((rows) => rows.length > 0)
      : false;

  let loginsAdded = 0;

  // Each login also adds its address to the customer, which the next one reads.
  await inOrder(addresses, async (address) => {
    const login = await findLogin(client, portal.id, address);

    if (login && login.accountId !== account.id)
      throw fail('TAKEN', `Another account on this portal signs in with ${address.value}`, {
        field: 'logins',
        id: login.accountId,
        values: [address.value],
      });

    if (login) return;

    await addLogin(client, account, address);
    loginsAdded += 1;
  });

  // Also when it only added to an account already there.
  if (created || passwordSet || loginsAdded > 0)
    await recordAudit(client, {
      action: 'customer_account.imported',
      targetType: 'customer_account',
      targetId: account.id,
      targetLabel: addresses[0]?.value ?? account.id,
      metadata: {
        portalId: portal.id,
        customerId: customer.id,
        created: Boolean(created),
        passwordSet,
        loginsAdded: created ? addresses.length : loginsAdded,
      },
    });

  const [shown] = await accountRows(client).where(eq(customerAccounts.id, account.id));

  if (!shown) throw new Error('the account was not saved');

  return shown;
};

import type { ImportedCustomerAccount } from '@erxes/core-contract';
import { customerAccounts, customers, type Db, newId, portals } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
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

/**
 * Keeps a customer's portal account from old erxes: its id, times, password hash and proven
 * emails and phones, so they sign in as before. Nothing is sent to them. Retry-safe: an account
 * already there gets the missing logins, and the password only when it has none.
 */
export const importCustomerAccount = async (client: Db, input: ImportedCustomerAccount) => {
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
  if (!account)
    throw fail('TAKEN', `Another account already has the id ${input.id}`, {
      field: 'id',
      id: input.id,
    });

  if (!account.passwordHash && input.passwordHash)
    await client
      .update(customerAccounts)
      .set({ passwordHash: input.passwordHash })
      .where(eq(customerAccounts.id, account.id));

  // Each login also adds its address to the customer, which the next one reads.
  await inOrder(addresses, async (address) => {
    const login = await findLogin(client, portal.id, address);

    if (login && login.accountId !== account.id)
      throw fail('TAKEN', `Another account on this portal signs in with ${address.value}`, {
        field: 'logins',
        id: login.accountId,
        values: [address.value],
      });

    if (!login) await addLogin(client, account, address);
  });

  if (created)
    await recordAudit(client, {
      action: 'customer_account.imported',
      targetType: 'customer_account',
      targetId: account.id,
      targetLabel: addresses[0]?.value ?? account.id,
      metadata: { portalId: portal.id, customerId: customer.id, logins: addresses.length },
    });

  const [shown] = await accountRows(client).where(eq(customerAccounts.id, account.id));

  if (!shown) throw new Error('the account was not saved');

  return shown;
};

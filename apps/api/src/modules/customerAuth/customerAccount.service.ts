import type { CustomerProfile, DataExtensionValues } from '@erxes/core-contract';
import {
  caller,
  customerLogins,
  customerSessions,
  type Db,
  requestOrgId,
  portals,
  withOrg,
} from '@erxes/core-db';
import { and, asc, desc, eq, getTableColumns, gt, isNull, sql } from 'drizzle-orm';
import { fail, notFound } from '~/http/errors';
import { requestInfo } from '~/http/requestContext';
import { wholeList } from '~/lib/keyset';
import { lockKeys, lockRows } from '~/lib/locks';
import { recordAudit } from '~/modules/audit/audit.service';
import { findCustomer } from '~/modules/customers/customerRows';
import { updateCustomer } from '~/modules/customers/customers.service';
import { accountDeleted, removeCustomerAccount } from '~/modules/portals/portals.service';
import { issueCode, proveCode } from './customerCodeReplies';
import { type Address, addressOf, type PhoneMethod } from './customerCodes';
import { checkTheirValues, profileOf } from './customerFields';
import { addLogin, findLogin, lockLogin } from './customerLogins';
import { discardPicture, isPortalPicture, storePicture } from './customerPictures';

// The signed-in customer (`caller('customer')`): their profile, and their account on the portal.

export const myProfile = () =>
  withOrg(requestOrgId(), (tx) => profileOf(tx, caller('customer').customerId));

type ProfileChanges = Partial<
  Pick<CustomerProfile, 'firstName' | 'lastName' | 'avatarUrl' | 'birthDate'>
> & { values?: DataExtensionValues };

/** Saves the changes; a picture they uploaded goes once their profile no longer shows it. */
const saveProfile = async (tx: Db, changes: ProfileChanges) => {
  const { customerId } = caller('customer');

  // Two pictures at once: the second deletes the one the first saved.
  await lockRows(tx, 'core_customers', [customerId]);

  const before = await findCustomer(tx, customerId);

  // The address the profile gave them, sent back by a form: the picture stays.
  const sentBack = changes.avatarUrl ? await isPortalPicture(tx, changes.avatarUrl) : false;
  const avatarUrl = sentBack ? before.avatarUrl : changes.avatarUrl;

  await updateCustomer(tx, customerId, { ...changes, avatarUrl });

  if (avatarUrl !== undefined && avatarUrl !== before.avatarUrl) {
    await discardPicture(tx, before.avatarUrl);
  }

  return profileOf(tx, customerId);
};

/** Their name, picture, birth date and the fields customers fill in; nothing staff keep. */
export const updateMyProfile = (changes: ProfileChanges) =>
  withOrg(requestOrgId(), async (tx) => {
    if (changes.values) await checkTheirValues(tx, changes.values);

    return saveProfile(tx, changes);
  });

export const setMyPicture = async (file: File) => {
  const avatarUrl = await storePicture(file);

  return withOrg(requestOrgId(), (tx) => saveProfile(tx, { avatarUrl }));
};

/** The signed-in account's logins. */
const myLoginRows = () => eq(customerLogins.accountId, caller('customer').accountId);

export const myLogins = () =>
  withOrg(requestOrgId(), async (tx) => ({
    data: await wholeList((limit) =>
      tx
        .select()
        .from(customerLogins)
        .where(myLoginRows())
        .orderBy(asc(customerLogins.createdAt))
        .limit(limit),
    ),
  }));

/** The portal the signed-in account belongs to, with how its codes go. */
const myPortal = () =>
  withOrg(requestOrgId(), async (tx) => {
    const [portal] = await tx
      .select()
      .from(portals)
      .where(eq(portals.id, caller('customer').portalId))
      .limit(1);

    if (!portal) throw notFound('Portal');

    return portal;
  });

/**
 * Sends a code to a new address for the account. An address another account
 * signs in with gets no code, with the same answer, so nobody learns it is taken.
 */
export const sendAddLoginCode = async (input: Address & { method?: PhoneMethod }) => {
  const address = addressOf(input);
  const portal = await myPortal();
  const { ip } = requestInfo();
  const { accountId } = caller('customer');

  return issueCode(
    portal,
    address,
    'add_login',
    async (tx) => ({ accountId, ip, deliver: !(await findLogin(tx, portal.id, address)) }),
    input.method,
  );
};

const loginTaken = () =>
  fail('TAKEN', 'Someone already signs in with this address', { field: 'value' });

export const confirmAddLogin = async (input: Address & { code: string }) => {
  const { accountId, portalId, customerId } = caller('customer');
  const address = addressOf(input);

  await proveCode(await myPortal(), address, 'add_login', input.code, accountId);

  return withOrg(requestOrgId(), async (tx) => {
    await lockLogin(tx, portalId, address);

    if (await findLogin(tx, portalId, address)) throw loginTaken();

    return addLogin(tx, { id: accountId, portalId, customerId }, address);
  });
};

export const removeMyLogin = (id: string) =>
  withOrg(requestOrgId(), async (tx) => {
    const { accountId } = caller('customer');

    // One removal at a time per account: two at once can't remove the last two.
    await lockKeys(tx, [`customer-logins:${requestOrgId()}:${accountId}`]);

    const mine = await tx
      .select({ id: customerLogins.id })
      .from(customerLogins)
      .where(myLoginRows());

    if (!mine.some((login) => login.id === id)) throw notFound('Login');

    if (mine.length === 1) {
      throw fail('LAST_LOGIN', 'Add another address before removing your last one');
    }

    await tx.delete(customerLogins).where(eq(customerLogins.id, id));

    return { ok: true as const };
  });

/** The signed-in account's live sessions. */
const activeSessions = () =>
  and(
    eq(customerSessions.accountId, caller('customer').accountId),
    isNull(customerSessions.revokedAt),
    gt(customerSessions.expiresAt, sql`now()`),
  );

export const mySessions = () =>
  withOrg(requestOrgId(), async (tx) => ({
    data: await wholeList((limit) =>
      tx
        .select({
          ...getTableColumns(customerSessions),
          current: sql<boolean>`${customerSessions.id} = ${caller('customer').sessionId}`,
        })
        .from(customerSessions)
        .where(activeSessions())
        .orderBy(desc(customerSessions.lastUsedAt))
        .limit(limit),
    ),
  }));

export const revokeMySession = (id: string) =>
  withOrg(requestOrgId(), async (tx) => {
    const [revoked] = await tx
      .update(customerSessions)
      .set({ revokedAt: sql`now()` })
      .where(and(activeSessions(), eq(customerSessions.id, id)))
      .returning({ id: customerSessions.id });

    if (!revoked) throw notFound('Session');

    return { ok: true as const };
  });

export const signOutEverywhere = () =>
  withOrg(requestOrgId(), async (tx) => {
    await tx
      .update(customerSessions)
      .set({ revokedAt: sql`now()` })
      .where(activeSessions());

    return { ok: true as const };
  });

/**
 * Deletes the signed-in account, as staff can: its logins and sessions go, so every device is
 * signed out. The customer record and their accounts on other portals stay.
 */
export const deleteMyAccount = () =>
  withOrg(requestOrgId(), async (tx) => {
    const { accountId, customerId } = caller('customer');

    await recordAudit(
      tx,
      accountDeleted(await removeCustomerAccount(tx, { customerId, id: accountId })),
    );

    return { ok: true as const };
  });

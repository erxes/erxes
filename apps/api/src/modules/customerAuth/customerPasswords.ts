import { customerLogins, runAs, system, withOrg } from '@erxes/core-db';
import { eq, sql } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { fixedWindow } from '~/http/rateLimit';
import { hashPassword, verifyPassword } from '~/lib/crypto';
import { openSession, type SignInRequest, signInWithCode } from './customerAuth.service';
import { type Address, addressOf } from './customerCodes';
import { findLogin } from './customerLogins';

export const noPasswords = () =>
  fail('SIGN_IN_UNAVAILABLE', "This portal doesn't sign in with a password");

const invalidCredentials = () => fail('INVALID_CREDENTIALS', 'Wrong email, phone or password');

let perAddress: ReturnType<typeof fixedWindow> | undefined;

const countTry = async (portalId: string, address: Address) => {
  perAddress ??= fixedWindow({ windowSeconds: 900, max: 10 });

  const retryAfter = await perAddress(
    `customer-password:${portalId}:${address.kind}:${address.value}`,
  );

  if (retryAfter !== null) {
    throw fail(
      'TOO_MANY_ATTEMPTS',
      `Too many tries for this address: try again in ${retryAfter} seconds`,
    );
  }
};

export const signInWithPassword = async (
  input: Address & { password: string },
  request: SignInRequest,
) => {
  const { portal } = request;

  if (!portal.passwordSignIn) throw noPasswords();

  const address = addressOf(input);

  await countTry(portal.id, address);

  const checked = await withOrg(portal.orgId, (tx) => findLogin(tx, portal.id, address));

  if (!(await verifyPassword(input.password, checked?.passwordHash ?? null))) {
    throw invalidCredentials();
  }

  return withOrg(portal.orgId, (tx) =>
    runAs(system('customer sign-in'), async () => {
      const login = await findLogin(tx, portal.id, address);

      if (!login?.passwordHash || login.passwordHash !== checked?.passwordHash) {
        throw invalidCredentials();
      }

      await tx
        .update(customerLogins)
        .set({ lastUsedAt: sql`now()` })
        .where(eq(customerLogins.id, login.id));

      return openSession(tx, portal, address.kind, {
        accountId: login.accountId,
        customerId: login.customerId,
        signedUp: false,
        created: false,
      });
    }),
  );
};

export const resetPassword = async (
  input: Address & { code: string; password: string },
  request: SignInRequest,
) => {
  if (!request.portal.passwordSignIn) throw noPasswords();

  return signInWithCode(input, request, await hashPassword(input.password));
};

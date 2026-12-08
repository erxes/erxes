import type { coreContract } from '@erxes/core-contract';
import type { InferContractRouterInputs } from '@orpc/contract';
import { recordAudit } from '~/modules/audit/audit.service';
import {
  caller,
  db,
  organizations,
  requestOrgId,
  roles,
  runAs,
  system,
  users,
  withOrg,
  withSystem,
} from '@erxes/core-db';
import { effectivePermissions } from '~/modules/roles/roles.service';
import { assertNotLockedOut, twoFactorChallenge } from './twoFactor.service';
import { and, eq, sql } from 'drizzle-orm';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { hashPassword, isCurrentPasswordHash, verifyPassword } from '~/lib/crypto';
import { asMember } from './account.service';
import { type ExampleLanguage, exampleDataJob } from '~/modules/organizations/exampleData';

const invalidCredentials = () => fail('INVALID_CREDENTIALS', 'Wrong email or password');

/** `acme.erxes.io` → `acme`; plain hosts (localhost, IPs) name no organisation. */
export const subdomainFromHost = (host?: string): string | undefined => {
  const name = (host ?? '').split(':')[0]?.toLowerCase() ?? '';

  if (!name.includes('.') || /^\d+(\.\d+){3}$/.test(name)) {
    return undefined;
  }

  return name.split('.')[0] || undefined;
};

/**
 * The member with this email, in the named organisation or, with none named,
 * the only one that has it. Before the organisation is known: the one narrow
 * lookup across organisations (by email, at most two rows).
 */
const findAccount = async (email: string, subdomain: string | undefined) => {
  const rows = await withSystem('sign-in discovery', (tx) =>
    tx
      .select({ user: users, organization: organizations })
      .from(users)
      .innerJoin(organizations, eq(organizations.id, users.orgId))
      .where(
        and(
          sql`lower(${users.email}) = ${email}`,
          eq(users.canSignIn, true),
          // erxes support comes in only through erxes.io's link.
          eq(users.isSupport, false),
          subdomain ? sql`lower(${organizations.subdomain}) = ${subdomain}` : undefined,
        ),
      )
      .limit(2),
  );

  if (rows.length > 1) {
    throw fail(
      'ORGANIZATION_REQUIRED',
      'This email belongs to several organisations: sign in at your organisation address',
    );
  }

  return rows[0];
};

type Account = NonNullable<Awaited<ReturnType<typeof findAccount>>>;

/** A failed sign-in goes in the audit log: the account's, or the organisation's for an unknown email. */
const recordFailure = async (
  match: Account | undefined,
  valid: boolean,
  email: string,
  subdomain: string | undefined,
) => {
  if (match) {
    await withOrg(match.user.orgId, (tx) =>
      runAs(asMember(match.user), () =>
        recordAudit(tx, {
          action: 'auth.sign_in_failed',
          targetType: 'user',
          targetId: match.user.id,
          targetLabel: match.user.email,
          metadata: { reason: valid ? `account ${match.user.status}` : 'wrong password' },
        }),
      ),
    );

    return;
  }

  // An unknown email at a known organisation: worth seeing (guessing, typos).
  if (subdomain) {
    const [organization] = await withSystem('sign-in discovery', (tx) =>
      tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(sql`lower(${organizations.subdomain}) = ${subdomain}`)
        .limit(1),
    );

    if (organization) {
      await withOrg(organization.id, (tx) =>
        runAs(system('sign-in'), () =>
          recordAudit(tx, {
            action: 'auth.sign_in_failed',
            targetType: 'user',
            targetLabel: email,
            metadata: { reason: 'unknown email' },
          }),
        ),
      );
    }
  }
};

/**
 * A password stored in an older format (core's scrypt, old erxes' bcrypt) is
 * re-saved as argon2id once it has been checked. A password changed meanwhile
 * stays as it is.
 */
const upgradePasswordHash = async (user: Account['user'], password: string) => {
  const stored = user.passwordHash;

  if (stored === null || isCurrentPasswordHash(stored)) return;

  const passwordHash = await hashPassword(password);

  await withOrg(user.orgId, (tx) =>
    tx
      .update(users)
      .set({ passwordHash })
      .where(and(eq(users.id, user.id), eq(users.passwordHash, stored))),
  );
};

/**
 * Checks email + password in one organisation. The organisation comes from
 * the request, then the address, then DEFAULT_SUBDOMAIN; with none of them it
 * is the only organisation that has this email. Every failure answers the
 * same, so the response never tells whether an email exists.
 */
export const signIn = async (
  input: InferContractRouterInputs<typeof coreContract>['auth']['signIn'],
  host?: string,
) => {
  const email = input.email.trim().toLowerCase();

  const subdomain =
    input.subdomain?.trim().toLowerCase() ||
    subdomainFromHost(host) ||
    config.auth.defaultSubdomain;

  const match = await findAccount(email, subdomain);

  if (match) await assertNotLockedOut(match.user.orgId, match.user.id);

  const valid = await verifyPassword(input.password, match?.user.passwordHash ?? null);

  if (!match || !valid || match.user.status !== 'active') {
    await recordFailure(match, valid, email, subdomain);

    throw invalidCredentials();
  }

  await upgradePasswordHash(match.user, input.password);

  // The password was right; two-factor members still owe the second step.
  if (match.user.totpEnabledAt) {
    return {
      twoFactorRequired: true as const,
      challenge: await twoFactorChallenge(match.user.orgId, match.user.id),
    };
  }

  await recordSignedIn(match.user);

  return getSession(match.user.orgId, match.user.id);
};

export const recordSignedIn = (
  user: { id: string; orgId: string; role: string; email: string | null },
  metadata?: Record<string, unknown>,
) =>
  withOrg(user.orgId, (tx) =>
    runAs(asMember(user), () =>
      recordAudit(tx, {
        action: 'auth.signed_in',
        targetType: 'user',
        targetId: user.id,
        targetLabel: user.email,
        metadata,
      }),
    ),
  );

export const getSession = async (orgId: string, userId: string) =>
  withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({
        user: users,
        organization: organizations,
        permissions: roles.permissions,
        hasPassword: sql<boolean>`${users.passwordHash} is not null`,
      })
      .from(users)
      .innerJoin(organizations, eq(organizations.id, users.orgId))
      .innerJoin(roles, and(eq(roles.orgId, users.orgId), eq(roles.key, users.role)))
      .where(eq(users.id, userId))
      .limit(1);

    if (!row) {
      throw fail('UNAUTHORIZED', 'Sign in to continue');
    }

    return {
      user: row.user,
      organization: row.organization,
      // Spelled out for the UI: what this member may do.
      permissions: await effectivePermissions(tx, {
        role: row.user.role,
        permissions: row.permissions,
        ...(row.user.isSupport ? { support: true } : {}),
      }),
      hasPassword: row.hasPassword,
      appearance: row.user.appearance,
    };
  });

/**
 * The member finished the welcome steps: remembered for every browser (first
 * time only). An owner may ask for example data: a job seeds it right
 * after, while the organisation has no contacts.
 */
export const markOnboarded = async (
  input: { exampleData?: boolean; language?: ExampleLanguage } = {},
) => {
  const { userId, role } = caller('user');
  const orgId = requestOrgId();
  const tx = db();

  await tx
    .update(users)
    .set({ onboardedAt: sql`coalesce(${users.onboardedAt}, now())` })
    .where(eq(users.id, userId));

  // Queued with the change: seeded right after (see `exampleDataJob`).
  if (input.exampleData && role === 'owner') {
    await exampleDataJob.enqueue(tx, {
      orgId,
      payload: { userId, language: input.language ?? 'en' },
      dedupeKey: `example-data:${orgId}`,
    });
  }

  return getSession(orgId, userId);
};

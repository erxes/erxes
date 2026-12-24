import {
  caller,
  newId,
  organizations,
  requestOrgId,
  users,
  withOrg,
  withSystem,
} from '@erxes/core-db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '~/config';
import { fail } from '~/http/errors';
import { signJwt, verifyJwt } from '~/lib/signing';
import { appLink } from '~/modules/email/email';
import { notDeleted } from '~/modules/organizations/live';
import { spendToken } from './usedTokens';

const SWITCH_TYP = 'erxes-switch+jwt';

/** Long enough to follow the link, too short to be worth stealing. */
const SWITCH_SECONDS = 60;

const SwitchClaims = z.object({
  org: z.string(),
  sub: z.string(),
  /** The member's session version when the link was made: signing out everywhere ends it too. */
  sv: z.number(),
  /** Their role when it was made: one changed since may be higher than the link was allowed. */
  role: z.string(),
  /** The name of the organisation they came from, for the audit log. */
  from: z.string(),
  jti: z.string(),
  exp: z.number(),
});

/** Who may sign in to an organisation: erxes support comes in only through erxes.io's link. */
const signsIn = and(
  eq(users.status, 'active'),
  eq(users.canSignIn, true),
  eq(users.isSupport, false),
);

/**
 * The signed-in member's accounts on this server: the active members with their email, one per
 * organisation, this one included. The one lookup across organisations, by email.
 */
const myAccounts = async () => {
  const orgId = requestOrgId();
  const { userId } = caller('user');

  const [me] = await withOrg(orgId, (tx) =>
    tx
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.id, userId), signsIn)),
  );

  if (!me?.email) return [];

  const email = me.email.toLowerCase();

  return withSystem('organisation switcher', (tx) =>
    tx
      .select({
        id: organizations.id,
        name: organizations.name,
        userId: users.id,
        role: users.role,
        sessionVersion: users.sessionVersion,
      })
      .from(users)
      .innerJoin(organizations, eq(organizations.id, users.orgId))
      .where(and(eq(sql`lower(${users.email})`, email), signsIn, notDeleted))
      .orderBy(asc(organizations.name), asc(organizations.id))
      .limit(100),
  );
};

export const listMyOrganizations = async () => ({
  data: config.auth.organizationSwitcher ? await myAccounts() : [],
});

const RANKS = new Map([
  ['owner', 2],
  ['admin', 1],
]);

const rankOf = (role: string) => RANKS.get(role) ?? 0;

/**
 * Where to send the browser to open another of the member's organisations. The same email is
 * taken as the same person, which the server's operator vouches for with ORG_SWITCHER; but an
 * admin can add any email to their own team, so a link never signs in to a higher role than the
 * one it comes from: that organisation asks for its own sign-in.
 */
export const switchOrganization = async (organizationId: string) => {
  const accounts = config.auth.organizationSwitcher ? await myAccounts() : [];
  const from = accounts.find(({ id }) => id === requestOrgId());
  const target = accounts.find(({ id }) => id === organizationId);

  if (!from || !target) throw fail('NOT_FOUND', 'You have no account in this organisation');

  if (target === from || rankOf(target.role) > rankOf(from.role))
    return { url: await withOrg(target.id, (tx) => appLink(tx, '/')) };

  const token = await signJwt(
    { org: target.id, sv: target.sessionVersion, role: target.role, from: from.name },
    {
      typ: SWITCH_TYP,
      audience: 'erxes-core',
      subject: target.userId,
      expiresInSeconds: SWITCH_SECONDS,
      jti: newId(),
    },
  );

  return {
    url: await withOrg(target.id, (tx) => appLink(tx, `/core/v1/auth/switch?token=${token}`)),
  };
};

/** The member a switch link signs in, once; throws for a forged, stale or spent one. */
export const redeemSwitch = async (token: string) => {
  if (!config.auth.organizationSwitcher) throw fail('NOT_FOUND', 'No organisation switcher here');

  const claims = await verifyJwt(token, SwitchClaims, {
    typ: SWITCH_TYP,
    audience: 'erxes-core',
    maxTokenAge: `${SWITCH_SECONDS}s`,
  });

  if (!(await spendToken(`switch:${claims.jti}`, claims.exp)))
    throw fail('TOKEN_USED', 'This link was already used');

  const [user] = await withOrg(claims.org, (tx) =>
    tx
      .select({
        id: users.id,
        orgId: users.orgId,
        role: users.role,
        email: users.email,
        sessionVersion: users.sessionVersion,
        twoFactor: sql<boolean>`${users.totpEnabledAt} is not null`,
      })
      .from(users)
      .where(
        and(
          eq(users.id, claims.sub),
          eq(users.sessionVersion, claims.sv),
          eq(users.role, claims.role),
          signsIn,
        ),
      ),
  );

  if (!user) throw fail('NOT_A_MEMBER', 'This account can no longer sign in');

  return { user, from: claims.from };
};

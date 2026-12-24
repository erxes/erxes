import type { Request, Response } from 'express';
import { memberOf, sessionClaims } from '~/http/auth';
import { SESSION_COOKIE, sessionCookieOptions } from '~/http/cookies';
import { startSession } from '~/http/session';
import { recordSignedIn } from './auth.service';
import { redeemSwitch } from './organizationSwitch.service';
import { twoFactorChallenge } from './twoFactor.service';

/** Already signed in here as this member: their second step, if they owe one, is behind them. */
const signedInAs = async (req: Request, user: { id: string; orgId: string }) => {
  const session = await sessionClaims(req);

  if (session?.userId !== user.id || session.orgId !== user.orgId) return false;

  return Boolean(await memberOf(session.orgId, session.userId, session.sessionVersion));
};

/**
 * `GET /core/v1/auth/switch?token=`: opens the organisation `auth.switchOrganization` made the
 * link for. A two-factor member still owes that account's code, on the sign-in page. A link that
 * no longer works opens the address as it is, signed in there or not.
 */
export const openSwitch = async (req: Request, res: Response) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';

  const opened = await redeemSwitch(token).catch((error: unknown) => {
    req.log.warn({ err: error }, 'organisation switch refused');

    return null;
  });

  // The address held a token: neither caches nor the next site see it.
  res.set({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });

  if (!opened || (await signedInAs(req, opened.user))) return res.redirect(302, '/');

  const { user, from } = opened;

  if (user.twoFactor) {
    // Whoever else was signed in on this browser: the page asks for the code only when signed out.
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(req), maxAge: undefined });

    const challenge = await twoFactorChallenge(user.orgId, user.id, { from, role: user.role });

    return res.redirect(302, `/#two-factor=${challenge}`);
  }

  await recordSignedIn(user, { method: 'switch', from });
  await startSession(req, res, {
    userId: user.id,
    orgId: user.orgId,
    sessionVersion: user.sessionVersion,
  });

  return res.redirect(302, '/');
};

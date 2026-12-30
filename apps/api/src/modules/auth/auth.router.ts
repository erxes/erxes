import { caller, db, requestOrgId, runAs, withOrg, withSystem } from '@erxes/core-db';
import {
  completeTwoFactor,
  disableTwoFactor,
  enableTwoFactor,
  regenerateRecoveryCodes,
  setupTwoFactor,
} from '~/modules/auth/twoFactor.service';
import { acceptInvitation, invitationInfo } from '~/modules/auth/tokens.service';
import { findWorkspace } from '~/modules/auth/workspace.service';
import { requestPasswordReset, resetPassword } from '~/modules/auth/passwordReset.service';
import { forgetAssistantSession } from '~/modules/notifications/assistantPush';
import { memberOf, sessionClaims } from '~/http/auth';
import { fail } from '~/http/errors';
import { recordAudit } from '~/modules/audit/audit.service';
import { SESSION_COOKIE, sessionCookieOptions } from '~/http/cookies';
import { startSession as startBrowserSession } from '~/http/session';
import {
  changeOwnPassword,
  mySignIns,
  sessionVersionOf,
  signOutEverywhere,
  updateAppearance,
} from '~/modules/auth/account.service';
import { getSession, markOnboarded, signIn, recordSignedIn } from '~/modules/auth/auth.service';
import { listMyOrganizations, switchOrganization } from '~/modules/auth/organizationSwitch.service';
import { listSignInProviders, signInWithProvider } from '~/modules/auth/providerSignIn.service';
import { headerTimeZone } from '~/lib/orgTime';
import { runSetup, setupRequired } from '~/modules/setup/setup.service';
import { httpOf, scoped, unscoped, type CoreContext } from '~/orpc';

/** Signs the member in on this browser (HttpOnly session cookie). */
const startSession = async (context: CoreContext, userId: string, orgId: string) => {
  const sessionVersion = await withOrg(orgId, () => sessionVersionOf(userId));

  const { req, res } = httpOf(context);

  await startBrowserSession(req, res, { userId, orgId, sessionVersion });
};

/** A checked sign-in: two-factor members get no session until the second step. */
const finishSignIn = async <T extends { user: { id: string }; organization: { id: string } }>(
  context: CoreContext,
  result: T | { twoFactorRequired: true; challenge: string },
) => {
  if ('challenge' in result) return result;

  await startSession(context, result.user.id, result.organization.id);

  return result;
};

const endSession = (context: CoreContext) => {
  const { req, res } = httpOf(context);

  res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(req), maxAge: undefined });
};

export const authRouter = {
  setupStatus: unscoped.auth.setupStatus.handler(async () => ({
    required: await withSystem('setup status', (tx) => setupRequired(tx)),
  })),
  setup: unscoped.auth.setup.handler(async ({ input, context }) => {
    const { req } = httpOf(context);

    const { organization, owner } = await runSetup(
      input,
      req.get('host'),
      headerTimeZone(req.get('cf-timezone')),
    );

    await startSession(context, owner.id, organization.id);

    return getSession(organization.id, owner.id);
  }),
  signIn: unscoped.auth.signIn.handler(async ({ input, context }) =>
    finishSignIn(context, await signIn(input, httpOf(context).req.get('host'))),
  ),
  signInProviders: unscoped.auth.signInProviders.handler(({ input, context }) =>
    listSignInProviders(input, httpOf(context).req.get('host')),
  ),
  workspace: unscoped.auth.workspace.handler(({ input, context }) =>
    findWorkspace(input.subdomain, httpOf(context).req.get('host')),
  ),
  organizations: unscoped.auth.organizations.handler(() => listMyOrganizations()),
  switchOrganization: unscoped.auth.switchOrganization.handler(async ({ input, context }) => {
    const { req } = httpOf(context);

    // The link signs a browser in: an app or a key acting as the member never gets one, not
    // even beside someone's session cookie.
    if (req.headers.authorization || !(await sessionClaims(req)))
      throw fail('NOT_ALLOWED', 'Switch organisations in erxes, signed in');

    return switchOrganization(input.organizationId);
  }),
  signInWithProvider: unscoped.auth.signInWithProvider.handler(async ({ input, context }) =>
    finishSignIn(context, await signInWithProvider(input, httpOf(context).req.get('host'))),
  ),
  signInTwoFactor: unscoped.auth.signInTwoFactor.handler(async ({ input, context }) => {
    const { orgId, userId, from } = await completeTwoFactor(input);
    const session = await getSession(orgId, userId);

    await recordSignedIn(session.user, {
      twoFactor: input.code ? 'app' : 'recovery code',
      ...(from ? { method: 'switch', from } : {}),
    });
    await startSession(context, userId, orgId);

    return session;
  }),
  twoFactorSetup: scoped.auth.twoFactorSetup.handler(() => setupTwoFactor(db())),
  twoFactorEnable: scoped.auth.twoFactorEnable.handler(async ({ input, context }) => {
    const result = await enableTwoFactor(db(), input.code);

    // Other sessions ended; this browser stays signed in.
    if (!httpOf(context).req.headers.authorization)
      await startSession(context, caller('user').userId, requestOrgId());

    return result;
  }),
  twoFactorDisable: scoped.auth.twoFactorDisable.handler(({ input }) =>
    disableTwoFactor(db(), input.password),
  ),
  twoFactorRecoveryCodes: scoped.auth.twoFactorRecoveryCodes.handler(({ input }) =>
    regenerateRecoveryCodes(db(), input.password),
  ),
  signOut: unscoped.auth.signOut.handler(async ({ context }) => {
    const session = await sessionClaims(httpOf(context).req, { signOut: true });

    const member = session && (await memberOf(session.orgId, session.userId));

    if (session && member) {
      await withOrg(session.orgId, (tx) =>
        runAs(member, async () => {
          await forgetAssistantSession(tx, session.sessionId);
          await recordAudit(tx, {
            action: 'auth.signed_out',
            targetType: 'user',
            targetId: session.userId,
          });
        }),
      );
    }

    endSession(context);

    return { ok: true as const };
  }),
  me: scoped.auth.me.handler(() => getSession(requestOrgId(), caller('user').userId)),
  onboarded: scoped.auth.onboarded.handler(({ input, context }) =>
    markOnboarded(input?.timezone ?? headerTimeZone(httpOf(context).req.get('cf-timezone'))),
  ),
  updateAppearance: scoped.auth.updateAppearance.handler(({ input }) => updateAppearance(input)),
  changePassword: scoped.auth.changePassword.handler(async ({ input, context }) => {
    const result = await changeOwnPassword(input);

    // Other sessions ended; this browser stays signed in (bearer callers get a fresh token next sign-in).
    if (!httpOf(context).req.headers.authorization)
      await startSession(context, caller('user').userId, requestOrgId());

    return result;
  }),
  requestPasswordReset: unscoped.auth.requestPasswordReset.handler(({ input, context }) =>
    requestPasswordReset(input, httpOf(context).req.get('host')),
  ),
  resetPassword: unscoped.auth.resetPassword.handler(async ({ input, context }) => {
    const { orgId, userId } = await resetPassword(input);

    await startSession(context, userId, orgId);

    return getSession(orgId, userId);
  }),
  invitation: unscoped.auth.invitation.handler(({ input }) => invitationInfo(input.token)),
  acceptInvitation: unscoped.auth.acceptInvitation.handler(async ({ input, context }) => {
    const { orgId, userId } = await acceptInvitation(input);

    await startSession(context, userId, orgId);

    return getSession(orgId, userId);
  }),
  signOutEverywhere: scoped.auth.signOutEverywhere.handler(async ({ context }) => {
    const result = await signOutEverywhere();

    endSession(context);

    return result;
  }),
  signIns: scoped.auth.signIns.handler(() => mySignIns()),
};

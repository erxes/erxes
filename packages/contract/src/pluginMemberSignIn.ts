import { APP_SIGN_IN_OUTCOMES } from '@erxes/core-db/enums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id } from './common';
import { COMMON_ERRORS } from './errors';

/** Looser than `NewPassword`: an app password opens no erxes account. */
const AppPassword = z.string().min(8, 'At least 8 characters').max(200);

const AppSignInOutcome = z.enum(APP_SIGN_IN_OUTCOMES);

export type AppSignInOutcome = z.infer<typeof AppSignInOutcome>;

/** Where a member stands with a plugin's app. */
export const MemberSignIn = z.object({
  /** On the team and not disabled. */
  active: z.boolean(),
  /** They have an erxes password: it opens the app too, and only they change it. */
  erxesPassword: z.boolean(),
  /**
   * An owner, or a role that manages the team: only an erxes password opens the app for them, so
   * nobody else can give out one that does.
   */
  managesTeam: z.boolean(),
  /**
   * Rises when their erxes password changes or they are signed out everywhere: end sessions started
   * before. A plugin that sets an app password ends its own.
   */
  sessionVersion: z.int(),
});

export type MemberSignIn = z.infer<typeof MemberSignIn>;

const Checked = MemberSignIn.extend({ outcome: AppSignInOutcome });

const base = oc.errors(COMMON_ERRORS);

/** A plugin's app signing in the organisation's members (in `pluginsContract`). */
export const pluginMemberSignInContract = {
  checkMemberPassword: base
    .route({
      method: 'POST',
      path: '/plugins/member-sign-in',
      summary: 'Check a member’s password',
      description:
        "Whether the password is the member's, for the plugin's app they sign in to (plugins with users:app_sign_in): their erxes password, or without one the app password a plugin set. A member with two-factor on types the 6-digit code right after the password. Members who don't sign in to erxes take no seat. Wrong passwords count toward the member's sign-in lockout",
    })
    .input(z.object({ userId: Id, password: z.string().min(1).max(300) }))
    .output(Checked),
  memberSignIn: base
    .route({
      method: 'GET',
      path: '/plugins/member-sign-in/{userId}',
      summary: 'Get a member’s app sign-in',
      description:
        "Whether the member is active, has an erxes password, manages the team, and their session version: ask before renewing an app session (plugins with users:app_sign_in). 404 NOT_FOUND when the id isn't a member's",
    })
    .input(z.object({ userId: Id }))
    .output(MemberSignIn),
  setMemberPassword: base
    .route({
      method: 'PUT',
      path: '/plugins/member-sign-in/{userId}/password',
      summary: 'Set a member’s app password',
      description:
        'Set the password a member without an erxes password opens the app with; it never opens erxes. A member with an erxes password changes that one, giving their current password: 403 NOT_ALLOWED without it, and for someone who manages the team and has none. A current password is checked, and counted, as `POST /plugins/member-sign-in` does: only `ok` changes it (plugins with users:app_sign_in)',
    })
    .input(
      z.object({
        userId: Id,
        password: AppPassword,
        currentPassword: z.string().min(1).max(300).optional(),
      }),
    )
    .output(Checked),
  sendMemberPasswordReset: base
    .route({
      method: 'POST',
      path: '/plugins/member-sign-in/{userId}/password-reset',
      summary: 'Email a member a password reset',
      description:
        'Email a member with an erxes password the link to choose a new one, as erxes’s own “Forgot password” does, at most 5 an hour (plugins with users:app_sign_in)',
    })
    .input(z.object({ userId: Id }))
    .output(z.object({ ok: z.literal(true) })),
};

import { caller, db, requestOrgId, users } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { signJwt } from '~/lib/signing';

/** JOSE `typ` of the tokens a plugin's app chats with as a member (`authenticate` reads them). */
export const MEMBER_CHAT_TYP = 'erxes-member-chat+jwt';

const MEMBER_CHAT_TTL_SECONDS = 15 * 60;

/**
 * A 15-minute token that acts as member `userId` in team chat, for the calling plugin's app they
 * signed in to (chat:members). It carries their session version, so a password change or a
 * sign-out everywhere ends it; `authenticate` checks the plugin keeps the scope on every request.
 */
export const memberChatToken = async (userId: string) => {
  const { plugin } = caller('plugin');

  const [member] = await db()
    .select({ id: users.id, sessionVersion: users.sessionVersion })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.kind, 'member'),
        eq(users.status, 'active'),
        eq(users.isSupport, false),
      ),
    )
    .limit(1);

  if (!member) throw fail('NOT_FOUND', 'No active team member has this id');

  const token = await signJwt(
    { org: requestOrgId(), plugin, sv: member.sessionVersion },
    {
      typ: MEMBER_CHAT_TYP,
      audience: 'erxes-core',
      subject: member.id,
      expiresInSeconds: MEMBER_CHAT_TTL_SECONDS,
    },
  );

  return {
    token,
    expiresAt: new Date(Date.now() + MEMBER_CHAT_TTL_SECONDS * 1000).toISOString(),
    userId: member.id,
  };
};

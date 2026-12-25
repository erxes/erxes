import { type Caller, pluginInstallations, plugins, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import type { Request } from 'express';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { callerOfRow, memberRow } from '~/http/members';
import { verifyJwt } from '~/lib/signing';
import { MEMBER_CHAT_TYP } from '~/modules/plugins/memberChat';

/** A message's files: start and finish an upload, read files by id. Never delete one. */
const opensFiles = (method: string, path: string) =>
  method === 'GET'
    ? /^\/files(\/[^/]+)?$/.test(path)
    : method === 'POST' && /^\/files(\/[^/]+\/complete)?$/.test(path);

/**
 * What a member chat token opens: conversations, their people, messages and calls, the team to
 * start one with, the member's own categories, the live stream that says they changed, and the files messages carry. Bridges and
 * chat's settings stay on the web.
 */
const opensChat = (method: string, path: string) =>
  path === '/stream' ||
  (/^\/chat\/(channels|direct|groups|people|messages|search|categories|calls)(\/|$)/.test(path) &&
    !path.endsWith('/bridges')) ||
  opensFiles(method, path);

const MemberChatClaims = z.object({
  sub: z.string(),
  org: z.string(),
  plugin: z.string(),
  sv: z.int(),
});

/** The plugin is active, and installed here with chat:members granted. */
const chatGranted = async (plugin: string, orgId: string) => {
  const [row] = await withOrg(orgId, (tx) =>
    tx
      .select({ grantedScopes: pluginInstallations.grantedScopes })
      .from(pluginInstallations)
      .innerJoin(plugins, eq(plugins.name, pluginInstallations.plugin))
      .where(
        and(
          eq(pluginInstallations.plugin, plugin),
          eq(pluginInstallations.status, 'active'),
          eq(plugins.status, 'active'),
        ),
      )
      .limit(1),
  );

  return row?.grantedScopes.includes('chat:members') ?? false;
};

/**
 * The member a plugin's app chats as: an active person on the team, at the token's session
 * version. The plugin vouches for who they are, so a member who doesn't sign in to erxes counts
 * too; AI employees and erxes support never do.
 */
const appMemberOf = async (orgId: string, userId: string, sessionVersion: number) => {
  const user = await memberRow(orgId, userId);

  if (user?.status !== 'active' || user.kind !== 'member' || user.isSupport) return null;

  return user.sessionVersion === sessionVersion ? callerOfRow(user) : null;
};

/**
 * A member chatting from a plugin's app (`POST /plugins/member-token`): team chat only, as the
 * member, while the plugin keeps chat:members here and the member stays active at the token's
 * session version.
 */
export const resolveMemberChat = async (
  req: Request,
  token: string,
): Promise<{ caller: Caller; orgId: string }> => {
  const claims = await verifyJwt(token, MemberChatClaims, {
    typ: MEMBER_CHAT_TYP,
    audience: 'erxes-core',
  }).catch(() => null);

  if (!claims) throw fail('UNAUTHORIZED', 'Sign in to continue');

  if (!opensChat(req.method, req.path))
    throw fail('MEMBERS_ONLY', 'This token opens team chat only');

  const member =
    (await chatGranted(claims.plugin, claims.org)) &&
    (await appMemberOf(claims.org, claims.sub, claims.sv));

  if (!member) throw fail('UNAUTHORIZED', 'Sign in to continue');

  req.sessionVersion = claims.sv;
  req.log.setBindings({ orgId: claims.org, actorId: member.userId, plugin: claims.plugin });

  return { caller: member, orgId: claims.org };
};

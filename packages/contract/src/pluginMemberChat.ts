import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id } from './common';
import { COMMON_ERRORS } from './errors';

/** `plugins.memberToken`'s answer: the member's chat token and when it ends. */
export const MemberChatToken = z.object({
  token: z.string(),
  expiresAt: z.iso.datetime(),
  userId: Id,
});

const base = oc.errors(COMMON_ERRORS);

/** A plugin's app chatting as the member who signed in to it (in `pluginsContract`). */
export const pluginMemberChatContract = {
  memberToken: base
    .route({
      method: 'POST',
      path: '/plugins/member-token',
      summary: 'Get a member chat token',
      description:
        "A 15-minute token that acts as one active team member in team chat only (`/chat/channels`, `/chat/direct`, `/chat/messages`, `/chat/search` and `/stream`), for the plugin's app they signed in to (plugins with chat:members). The plugin vouches for who they are, so members who don't sign in to erxes chat too. 404 NOT_FOUND when no active member has this id",
    })
    .input(z.object({ userId: Id }))
    .output(MemberChatToken),
};

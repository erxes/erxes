import { CHAT_CALL_KINDS, CHAT_CALL_STATES } from '@erxes/core-db/enums';
import { chatCalls } from '@erxes/core-db/schema';
import { oc } from '@orpc/contract';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { ChatPerson } from './chatShapes';
import { Id, isoDate } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

const { CALLS_OFF, CALL_ENDED, CALL_FAILED, CHANNEL_ARCHIVED } = ERRORS;

const base = oc.errors({ ...COMMON_ERRORS, CALLS_OFF, CALL_ENDED, CALL_FAILED, CHANNEL_ARCHIVED });

/** A call going on, or ringing, in a conversation. */
export const ChatCall = createSelectSchema(chatCalls, {
  id: Id,
  answeredAt: isoDate,
  createdAt: isoDate,
})
  .pick({
    id: true,
    channelId: true,
    kind: true,
    startedBy: true,
    answeredAt: true,
    createdAt: true,
  })
  .extend({
    /** The group's name; null for a direct conversation. */
    channelName: z.string().nullable(),
    /** Everyone it rang, and where each stands. */
    people: z.array(ChatPerson.extend({ state: z.enum(CHAT_CALL_STATES) })),
  });

export type ChatCall = z.infer<typeof ChatCall>;

/** A call, and the caller's own way to its sound and picture: the LiveKit server and their key. */
export const ChatCallEntry = z.object({ call: ChatCall, url: z.url(), token: z.string() });

export type ChatCallEntry = z.infer<typeof ChatCallEntry>;

const ok = z.object({ ok: z.literal(true) });

const CallId = z.object({ id: Id });

/** Voice and video calls in direct and group conversations, over a LiveKit server. */
export const chatCallsContract = {
  live: base
    .route({
      method: 'GET',
      path: '/chat/calls',
      summary: 'List calls going on',
      description:
        "Calls ringing or going on in the caller's conversations, the newest 20. `enabled` is false where the server has no calls set up",
    })
    .output(z.object({ enabled: z.boolean(), data: z.array(ChatCall).max(20) })),
  start: base
    .route({
      method: 'POST',
      path: '/chat/calls',
      successStatus: 201,
      summary: 'Start a call',
      description:
        "Rings the conversation's other members for 45 seconds and puts the caller in. While the conversation has a call already, the caller joins that one. 409 CALLS_OFF where the server has no calls set up; 502 CALL_FAILED when the call server doesn't answer",
    })
    .input(z.object({ channelId: Id, kind: z.enum(CHAT_CALL_KINDS) }))
    .output(ChatCallEntry),
  join: base
    .route({
      method: 'POST',
      path: '/chat/calls/{id}/join',
      summary: 'Answer or join a call',
      description:
        'Also to come back after leaving, while it goes on. 409 CALL_ENDED when it is over',
    })
    .input(CallId)
    .output(ChatCallEntry),
  decline: base
    .route({
      method: 'POST',
      path: '/chat/calls/{id}/decline',
      summary: 'Decline a call',
      description: 'It stops ringing for the caller, and ends when nobody is left to answer',
    })
    .input(CallId)
    .output(ok),
  leave: base
    .route({
      method: 'POST',
      path: '/chat/calls/{id}/leave',
      summary: 'Leave a call',
      description: 'The call ends once fewer than two people are in it and it rings nobody',
    })
    .input(CallId)
    .output(ok),
  seen: base
    .route({
      method: 'POST',
      path: '/chat/calls/{id}/seen',
      summary: "Say I'm still in a call",
      description:
        'Send it every 20 seconds while in the call; someone silent for 75 seconds has left. `delayMs` and `lostPercent`, the sound on its way, go to the log. 409 CALL_ENDED when it is over',
    })
    .input(
      CallId.extend({
        delayMs: z.int().min(0).max(60_000).optional(),
        lostPercent: z.number().min(0).max(100).optional(),
      }),
    )
    .output(ok),
};

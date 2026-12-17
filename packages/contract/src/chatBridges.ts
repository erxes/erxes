import { oc } from '@orpc/contract';
import { z } from 'zod';
import { ChatBridge, ChatBridgeChanges, ChatBridgeCreated, ChatBridgeInput } from './chatShapes';
import { Id, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

const { BRIDGE_REFUSED, CHANNEL_ARCHIVED } = ERRORS;

const base = oc.errors({ ...COMMON_ERRORS, BRIDGE_REFUSED, CHANNEL_ARCHIVED });

const BridgeId = z.object({ id: Id });

/**
 * Bridges carry a channel's messages to a channel of Slack, Discord, Telegram or any app with
 * webhooks, and bring that channel's messages in. A channel's owners and admins set them up.
 */
export const chatBridgesContract = {
  list: base
    .route({
      method: 'GET',
      path: '/chat/channels/{channelId}/bridges',
      summary: "List a channel's bridges",
      description: 'Its bridges to other apps, oldest first; their secrets stay hidden',
    })
    .input(z.object({ channelId: Id }))
    .output(listOf(ChatBridge)),
  create: base
    .route({
      method: 'POST',
      path: '/chat/channels/{channelId}/bridges',
      successStatus: 201,
      summary: 'Bridge a channel to another app',
      description:
        'Saves the tokens in the vault and answers the address the app posts to, shown only now. Telegram is pointed at it at once. 400 BRIDGE_REFUSED when the app refuses the token',
    })
    .input(ChatBridgeInput.extend({ channelId: Id }))
    .output(ChatBridgeCreated),
  update: base
    .route({
      method: 'PATCH',
      path: '/chat/bridges/{id}',
      summary: 'Change a bridge',
      description: 'Rename it, pause or resume it, change its direction or replace its tokens',
    })
    .input(ChatBridgeChanges.extend({ id: Id }))
    .output(ChatBridge),
  rotate: base
    .route({
      method: 'POST',
      path: '/chat/bridges/{id}/address',
      summary: "Renew a bridge's address",
      description: 'The old address stops working; the new one is shown only now',
    })
    .input(BridgeId)
    .output(ChatBridgeCreated),
  remove: base
    .route({
      method: 'DELETE',
      path: '/chat/bridges/{id}',
      summary: 'Remove a bridge',
      description: 'Stops the bridge and deletes its tokens; messages that crossed it stay',
    })
    .input(BridgeId)
    .output(z.object({ ok: z.literal(true) })),
  test: base
    .route({
      method: 'POST',
      path: '/chat/bridges/{id}/test',
      summary: 'Send a test message over a bridge',
      description:
        "Posts a short line to the other app's channel. 400 BRIDGE_REFUSED with the app's answer",
    })
    .input(BridgeId)
    .output(z.object({ ok: z.literal(true) })),
};

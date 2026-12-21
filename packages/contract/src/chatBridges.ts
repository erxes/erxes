import { oc } from '@orpc/contract';
import { z } from 'zod';
import { ChatBridge, ChatBridgeChanges, ChatBridgeConnection, ChatBridgeInput } from './chatShapes';
import { Id, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

const { BRIDGE_REFUSED, CHANNEL_ARCHIVED } = ERRORS;

const base = oc.errors({ ...COMMON_ERRORS, BRIDGE_REFUSED, CHANNEL_ARCHIVED });

const BridgeId = z.object({ id: Id });

/**
 * Bridges carry a channel's messages to a channel of Slack, Discord, Telegram or any app with
 * webhooks, and bring that channel's messages in, through the organisation's connections in
 * Settings › Integrations. A channel's owners and admins set them up.
 */
export const chatBridgesContract = {
  connections: base
    .route({
      method: 'GET',
      path: '/chat/bridge-connections',
      summary: 'List connections to bridge through',
      description:
        "The organisation's active Slack, Discord, Telegram and Webhook connections a channel can be bridged through, by name",
    })
    .output(listOf(ChatBridgeConnection)),
  overview: base
    .route({
      method: 'GET',
      path: '/chat/bridges',
      summary: 'List every bridge',
      description: "Every channel's bridges, failing ones first (Settings › Chat)",
    })
    .output(listOf(ChatBridge)),
  list: base
    .route({
      method: 'GET',
      path: '/chat/channels/{channelId}/bridges',
      summary: "List a channel's bridges",
      description: 'Its bridges to other apps, oldest first',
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
        "Through one of the organisation's connections. Telegram and Discord start bringing messages in at once; Slack and Webhook once the app posts to `inboundUrl`. 400 BRIDGE_REFUSED when the app can't be reached that way, 400 INVALID_INPUT when `asksAs` is not a member of the channel",
    })
    .input(ChatBridgeInput.extend({ channelId: Id }))
    .output(ChatBridge),
  update: base
    .route({
      method: 'PATCH',
      path: '/chat/bridges/{id}',
      summary: 'Change a bridge',
      description:
        "Rename it, pause or resume it, or change its direction, the app's channel or who AI employees answer as. 400 INVALID_INPUT when `asksAs` is not a member of the channel",
    })
    .input(ChatBridgeChanges.extend({ id: Id }))
    .output(ChatBridge),
  remove: base
    .route({
      method: 'DELETE',
      path: '/chat/bridges/{id}',
      summary: 'Remove a bridge',
      description: 'Stops the bridge; the connection stays, and messages that crossed it stay',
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

import { appEventType } from '@erxes/core-contract';
import { chatBridges } from '@erxes/core-db';
import { CHAT_BRIDGE_PROVIDERS } from '@erxes/core-db/enums';
import { and, eq, ne } from 'drizzle-orm';
import type { EventConsumer } from '~/modules/events/consumers';
import { CHAT_TRIGGER } from '~/modules/integrations/subscriptions';
import { channelOfMessage, chatInboundJob } from './inbound';
import { applyChange, CHANGE_OF } from './inboundChanges';

/** `app.slack.message_received` and the like: the events chat bridges listen for, by app. */
const PROVIDER_OF = new Map(
  CHAT_BRIDGE_PROVIDERS.map((provider) => [appEventType(provider, CHAT_TRIGGER), provider]),
);

/**
 * Chat bridges bring messages in through the integrations' `message_received` events: each
 * bridge listening on the event's subscription, for the app's channel the message was written
 * in, gets a job that saves it (`chat.inbound`). Edits and deletes there (`message_edited`,
 * `message_deleted`) change the message they brought in. Runs in the event's transaction.
 */
export const chatBridgesConsumer: EventConsumer = {
  name: 'core.chat',
  async handle(tx, event) {
    if (event.entityType !== 'integration_subscription' || !event.entityId) return;

    const change = CHANGE_OF.get(event.type);

    // Edits and deletes need no call to the app: applied here, in the event's transaction.
    if (change) {
      await applyChange(tx, { entityId: event.entityId, payload: event.payload }, change);

      return;
    }

    const provider = PROVIDER_OF.get(event.type);

    if (!provider) return;

    const channel = channelOfMessage(provider, event.payload);

    if (channel === undefined) return;

    const bridges = await tx
      .select({ id: chatBridges.id, externalChannelId: chatBridges.externalChannelId })
      .from(chatBridges)
      .where(
        and(
          eq(chatBridges.subscriptionId, event.entityId),
          ne(chatBridges.status, 'paused'),
          ne(chatBridges.direction, 'outbound'),
        ),
      );

    const matching = bridges.filter(
      (bridge) => channel === null || bridge.externalChannelId === channel,
    );

    await chatInboundJob.enqueueAll(
      tx,
      matching.map((bridge) => ({
        orgId: event.orgId,
        payload: { eventId: event.id, bridgeId: bridge.id },
        dedupeKey: `chat-inbound:${event.id}:${bridge.id}`,
      })),
    );
  },
};

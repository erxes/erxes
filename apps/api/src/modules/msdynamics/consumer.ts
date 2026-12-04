import type { EventConsumer } from '~/modules/events/consumers';
import { queueMsdOrder } from './sync';

/**
 * Microsoft Dynamics follows payments through their events, like eBarimt, so
 * payments and the plugins that sell know nothing of it: a paid invoice queues
 * its sales order. Runs in the event's transaction: the send is queued once,
 * whatever retries.
 */
export const msdynamicsConsumer: EventConsumer = {
  name: 'core.msdynamics',
  async handle(tx, event) {
    if (event.source !== 'core' || event.type !== 'core.payment.paid') return;

    if (event.entityType !== 'payment_invoice' || !event.entityId) return;

    await queueMsdOrder(tx, { orgId: event.orgId, id: event.entityId });
  },
};

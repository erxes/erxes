import { CHAT_NOTIFIED_EVENT, CoreEvent } from '@erxes/core-contract';
import {
  type Db,
  events,
  loyaltyPrograms,
  plugins,
  pluginInstallations,
  withOrg,
} from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { isAddressed } from '~/modules/events/addressed';
import type { EventConsumer } from '~/modules/events/consumers';
import { defineJob } from '~/modules/jobs/jobs';
import { matchesPattern } from '~/modules/webhooks/webhooks.service';
import { activeInstallation, deliverToPlugin } from './pluginDelivery';

type EventRow = typeof events.$inferSelect;

export const CORE_EVENT_TYP = 'erxes-core-event+jwt';

const PaymentPayload = z.object({
  source: z.string(),
  lines: z.array(z.object({ plugin: z.string().nullable() })).default([]),
});

/** The plugin's own invoice, or one with a line for it (an order and its delivery, paid at once). */
const paymentConcerns = (plugin: string, payload: unknown) => {
  const parsed = PaymentPayload.safeParse(payload);

  return (
    parsed.success &&
    (parsed.data.source === plugin || parsed.data.lines.some((line) => line.plugin === plugin))
  );
};

const LoyaltyPayload = z.object({ programId: z.string() });

const isLoyalty = (event: Pick<EventRow, 'type'>) => event.type.startsWith('core.loyalty.');

/** The plugins a loyalty event's programme names now; none for any other event. */
const namedBy = async (tx: Db, event: Pick<EventRow, 'type' | 'payload'>) => {
  const parsed = LoyaltyPayload.safeParse(event.payload);

  if (!isLoyalty(event) || !parsed.success) return [];

  const [program] = await tx
    .select({ plugins: loyaltyPrograms.plugins })
    .from(loyaltyPrograms)
    .where(eq(loyaltyPrograms.id, parsed.data.programId))
    .limit(1);

  return program?.plugins ?? [];
};

/**
 * May this plugin see this event? Payment events: its own invoices and those with a line for
 * it; eBarimt receipts: those of its own invoices (both `payments:read`); loyalty changes: those
 * of the programmes that name it (`named`), with `loyalty:read`; customers and companies:
 * `customers:read`; products: `products:read`; branches and departments:
 * `units:read`; team members (`core.user.*`): `users:read`; an agent's (`core.agent.*`, `core.plugin_agent.*`) and a bot's notification
 * (`core.notification.created`): the plugin it belongs to; who chat notified
 * (`core.chat.notified`): `chat:members`, whose apps chat as them; anything else from core or other plugins: `events:read`.
 */
const pluginMaySee = (
  plugin: string,
  scopes: string[],
  event: Pick<EventRow, 'type' | 'source' | 'payload'>,
  named: readonly string[],
) => {
  if (event.source === plugin) return false;

  if (event.type === CHAT_NOTIFIED_EVENT) return scopes.includes('chat:members');

  // An agent's runs go only to the plugin that talks in the conversation, or whose agent it is.
  if (isAddressed(event.type)) {
    return z.object({ plugin: z.literal(plugin) }).safeParse(event.payload).success;
  }

  if (event.type.startsWith('core.payment.') || event.type.startsWith('core.ebarimt.')) {
    return scopes.includes('payments:read') && paymentConcerns(plugin, event.payload);
  }

  if (isLoyalty(event)) return scopes.includes('loyalty:read') && named.includes(plugin);

  if (event.type.startsWith('core.customer.') || event.type.startsWith('core.company.'))
    return scopes.includes('customers:read');

  if (event.type.startsWith('core.product.')) return scopes.includes('products:read');

  if (event.type.startsWith('core.unit.')) return scopes.includes('units:read');

  if (event.type.startsWith('core.user.')) return scopes.includes('users:read');

  return scopes.includes('events:read');
};

/** The event and the plugin's active installation, or null when there is nothing to send. */
const loadDelivery = (orgId: string, plugin: string, eventId: string) =>
  withOrg(orgId, async (tx) => {
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
    const target = await activeInstallation(tx, plugin);
    const url = target?.manifest?.api?.url;

    // Uninstalled, suspended, scopes taken away, out of the programme, or the event is gone:
    // nothing to send.
    if (!event || !target || !url) return null;

    if (!pluginMaySee(plugin, target.scopes, event, await namedBy(tx, event))) return null;

    return { event, url };
  });

/**
 * One delivery: POST `{ id, type, organizationId, createdAt, data }` to
 * `<api.url>/events` with a 5-minute core token (`aud` the plugin, `sha` the
 * body's digest) and `Idempotency-Key: <event id>`. Anything but 2xx retries:
 * 10 attempts, each wait about twice the last (2 min first), up to 8 hours
 * apart: 9 to 17 hours in all.
 */
export const pluginEventJob = defineJob({
  queue: 'plugin.event',
  timeoutSeconds: 60,
  retry: { attempts: 10, delay: 120, maxDelay: 8 * 3600 },
  concurrency: 5,
  payload: z.object({ plugin: z.string(), eventId: z.string() }),
  async handle(job) {
    const { plugin } = job.payload;
    const delivery = await loadDelivery(job.orgId, plugin, job.payload.eventId);

    if (!delivery) return;

    const { event, url } = delivery;

    const body = JSON.stringify({
      id: event.id,
      type: event.type,
      organizationId: job.orgId,
      createdAt: event.createdAt.toISOString(),
      data: CoreEvent.parse(event),
    });

    await deliverToPlugin({
      plugin,
      url,
      path: '/events',
      orgId: job.orgId,
      kind: 'event',
      id: event.id,
      body,
      typ: CORE_EVENT_TYP,
      headers: { 'User-Agent': 'erxes-events/1', 'Erxes-Event-Id': event.id },
    });
  },
});

/**
 * `core.plugins`: events a plugin subscribed to in its manifest go to its
 * API, one job per plugin and event (retried; never blocks the stream).
 */
export const pluginEventsConsumer: EventConsumer = {
  name: 'core.plugins',
  async handle(tx, event) {
    const installed = await tx
      .select({
        plugin: pluginInstallations.plugin,
        scopes: pluginInstallations.grantedScopes,
        manifest: plugins.manifest,
      })
      .from(pluginInstallations)
      .innerJoin(plugins, eq(plugins.name, pluginInstallations.plugin))
      .where(and(eq(pluginInstallations.status, 'active'), eq(plugins.status, 'active')));

    const named = await namedBy(tx, event);

    const subscribed = installed.filter(
      (row) =>
        row.manifest?.api?.url &&
        (row.manifest.subscriptions ?? []).some((pattern) => matchesPattern(pattern, event.type)) &&
        pluginMaySee(row.plugin, row.scopes, event, named),
    );

    await pluginEventJob.enqueueAll(
      tx,
      subscribed.map((row) => ({
        orgId: event.orgId,
        payload: { plugin: row.plugin, eventId: event.id },
        dedupeKey: `${row.plugin}:${event.id}`,
      })),
    );
  },
};

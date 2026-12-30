import type { AutomationDefinition } from '@erxes/core-contract';
import { automations, chatBridges, type Db, integrationSubscriptions, newId } from '@erxes/core-db';
import { and, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { randomToken, sha256 } from '~/lib/crypto';
import { inOrder } from '~/lib/sequence';
import { removeSecretAs, saveSecret } from '~/modules/secrets/vault';
import { appOf, channelOf, HOOK_CHANNEL, paramsSchema, triggerOf } from './apps';
import { removeSubscription, sameTriggers } from './subscriptionState';
import { enqueueSync } from './subscriptionSync';

type AppTrigger = Extract<AutomationDefinition['trigger'], { kind: 'app' }>;

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted);

  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .toSorted(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, sorted(item)]),
    );

  return value;
};

const paramsKeyOf = (params: unknown) => sha256(JSON.stringify(sorted(params)));

export const resolveAppTrigger = (trigger: AppTrigger) => {
  const app = appOf(trigger.app);
  const definition = app && triggerOf(app.key, trigger.trigger);

  if (!app || !definition)
    return {
      ok: false as const,
      problem: `Unknown app trigger ${trigger.app}.${trigger.trigger}`,
    };

  const params = (paramsSchema(app, definition) ?? z.object({})).safeParse(trigger.params);

  if (!params.success)
    return {
      ok: false as const,
      problem: `${app.name}: ${params.error.issues[0]?.message ?? 'check the trigger settings'}`,
    };

  return { ok: true as const, app, definition, params: params.data };
};

const subscriptionIdentity = (trigger: AppTrigger) => {
  const resolved = resolveAppTrigger(trigger);

  if (!resolved.ok) return resolved;

  const channel = channelOf(resolved.definition);
  const paramsKey = paramsKeyOf(resolved.params);

  return {
    ...resolved,
    channel,
    paramsKey,
    where: and(
      eq(integrationSubscriptions.connectionId, trigger.connectionId),
      eq(integrationSubscriptions.channel, channel),
      eq(integrationSubscriptions.paramsKey, paramsKey),
    ),
  };
};

/** The existing subscription an app trigger would bind to, without creating one. */
export const findSubscriptionId = async (tx: Db, trigger: AppTrigger) => {
  const resolved = subscriptionIdentity(trigger);

  if (!resolved.ok) return null;

  const [found] = await tx
    .select({ id: integrationSubscriptions.id })
    .from(integrationSubscriptions)
    .where(resolved.where)
    .limit(1);

  return found?.id ?? null;
};

/** The subscription the trigger listens on, made the first time. */
export const subscriptionFor = async (tx: Db, trigger: AppTrigger) => {
  const resolved = subscriptionIdentity(trigger);

  if (!resolved.ok)
    throw fail('INVALID_AUTOMATION', resolved.problem, { problems: [resolved.problem] });

  const { channel, paramsKey, where: identity } = resolved;

  const [found] = await tx
    .select({ id: integrationSubscriptions.id })
    .from(integrationSubscriptions)
    .where(identity)
    .limit(1);

  if (found) return found.id;

  const secretId = await saveSecret(tx, randomToken(32));

  const [made] = await tx
    .insert(integrationSubscriptions)
    .values({
      id: newId(),
      connectionId: trigger.connectionId,
      app: resolved.app.key,
      channel,
      params: resolved.params,
      paramsKey,
      secretId,
      nextPollAt: resolved.definition.via === 'poll' ? new Date() : null,
    })
    .onConflictDoNothing()
    .returning({ id: integrationSubscriptions.id });

  if (made) return made.id;

  await removeSecretAs(tx, 'core', secretId);

  const [raced] = await tx
    .select({ id: integrationSubscriptions.id })
    .from(integrationSubscriptions)
    .where(identity)
    .limit(1);

  if (!raced) throw new Error('integration subscription vanished while it was being made');

  return raced.id;
};

/** The trigger a chat bridge listens with, on every app it bridges to. */
export const CHAT_TRIGGER = 'message_received';

/** And the ones it listens with where the app has them: edits and deletes. */
const CHAT_CHANGE_TRIGGERS = ['message_edited', 'message_deleted'] as const;

const chatTriggersOf = (app: string) => [
  CHAT_TRIGGER,
  ...CHAT_CHANGE_TRIGGERS.filter((trigger) => triggerOf(app, trigger)),
];

/** The triggers its active automations and the chat bridges bringing messages in listen with. */
const triggersInUse = async (tx: Db, { id, app }: { id: string; app: string }) => {
  const rows = await tx
    .selectDistinct({ event: automations.triggerEvent })
    .from(automations)
    .where(and(eq(automations.subscriptionId, id), eq(automations.status, 'active')));

  const [bridge] = await tx
    .select({ id: chatBridges.id })
    .from(chatBridges)
    .where(
      and(
        eq(chatBridges.subscriptionId, id),
        ne(chatBridges.status, 'paused'),
        ne(chatBridges.direction, 'outbound'),
      ),
    )
    .limit(1);

  const triggers = rows.flatMap((row) => row.event.split('.').slice(2));

  return [...new Set([...triggers, ...(bridge ? chatTriggersOf(app) : [])])].toSorted();
};

/** Brings each subscription's triggers in line with what listens on it, syncing its webhook. */
export const refreshSubscriptions = (tx: Db, ids: string[]) =>
  inOrder(ids, async (id) => {
    const [subscription] = await tx
      .select()
      .from(integrationSubscriptions)
      .where(eq(integrationSubscriptions.id, id))
      .for('update');

    if (!subscription) return;

    const triggers = await triggersInUse(tx, subscription);

    if (sameTriggers(triggers, subscription.triggers)) return;

    if (subscription.channel !== HOOK_CHANNEL && !triggers.length) {
      await removeSubscription(tx, subscription);

      return;
    }

    const hook = subscription.channel === HOOK_CHANNEL;

    await tx
      .update(integrationSubscriptions)
      .set({ triggers, status: hook ? 'syncing' : subscription.status, updatedAt: sql`now()` })
      .where(eq(integrationSubscriptions.id, id));

    if (hook) await enqueueSync(tx, id);
  });

export const listenFor = async (
  tx: Db,
  automationId: string,
  definition: AutomationDefinition | null,
) => {
  const [row] = await tx
    .select({ subscriptionId: automations.subscriptionId })
    .from(automations)
    .where(eq(automations.id, automationId))
    .limit(1);

  const next =
    definition?.trigger.kind === 'app' ? await subscriptionFor(tx, definition.trigger) : null;

  if (row?.subscriptionId !== next)
    await tx
      .update(automations)
      .set({ subscriptionId: next })
      .where(eq(automations.id, automationId));

  await refreshSubscriptions(
    tx,
    [...new Set([row?.subscriptionId, next])].flatMap((id) => (id ? [id] : [])),
  );
};

import {
  assistantDevices as devices,
  caller,
  type Db,
  newId,
  notifications,
  users,
  withOrg,
} from '@erxes/core-db';
import { and, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '~/config';
import { notAllowed } from '~/http/errors';
import { defineJob } from '~/modules/jobs/jobs';
import { deliveryFor } from './delivery';
import { sendAssistantPush } from './firebase';

const messages = new Map([
  ['core.assistant.work', 'An AI employee has an update for you.'],
  ['core.assistant.escalation', 'There’s news about a request for help.'],
  ['core.assistant.limit', 'An AI employee reached its monthly token limit.'],
  ['core.assistant.reply', 'Your Assistant reply is ready.'],
]);

export const assistantDevice = async (
  tx: Db,
  input: { token: string; enabled: boolean },
  sessionVersion: number | undefined,
) => {
  const { userId } = caller('user');

  if (sessionVersion === undefined) throw notAllowed('session', 'Sign in to register a phone');
  const { token } = input;

  if (input.enabled) {
    const expiresAt = new Date(Date.now() + config.auth.sessionHours * 3600000);
    const row = { userId, sessionVersion, expiresAt };
    await tx
      .delete(devices)
      .where(and(eq(devices.userId, userId), lt(devices.expiresAt, sql`now()`)));
    await tx
      .insert(devices)
      .values({ ...row, id: newId(), token })
      .onConflictDoUpdate({
        target: [devices.orgId, devices.token],
        set: {
          ...row,
          id: sql`case when ${devices.userId}=excluded.user_id and ${devices.sessionVersion}=excluded.session_version then ${devices.id} else excluded.id end`,
        },
      });
  } else {
    await tx.delete(devices).where(and(eq(devices.token, token), eq(devices.userId, userId)));
  }

  return { ok: true as const };
};

const active = () =>
  and(
    gt(devices.expiresAt, sql`now()`),
    eq(users.status, 'active'),
    eq(devices.sessionVersion, users.sessionVersion),
  );

/** One job per recipient device. Resolve the token again after commit and before each retry. */
export const assistantPushJob = defineJob({
  queue: 'assistant.push',
  payload: z.object({ deviceId: z.string(), notificationId: z.string() }),
  retry: { attempts: 5 },
  async handle({ orgId, payload: { deviceId, notificationId } }) {
    const [row] = await withOrg(orgId, (tx) =>
      tx
        .select({
          token: devices.token,
          kind: notifications.kind,
          settings: users.notificationSettings,
        })
        .from(devices)
        .innerJoin(users, eq(users.id, devices.userId))
        .innerJoin(notifications, eq(notifications.userId, devices.userId))
        .where(
          and(
            active(),
            eq(devices.id, deviceId),
            eq(notifications.id, notificationId),
            eq(notifications.source, 'core'),
            isNull(notifications.readAt),
          ),
        ),
    );

    if (!row || deliveryFor(row.settings, 'core', row.kind) === 'off') return;
    const message = messages.get(row.kind);

    if (!message) return;
    const result = await sendAssistantPush(row.token, notificationId, message);

    if (result === 'expired')
      await withOrg(orgId, (tx) => tx.delete(devices).where(eq(devices.id, deviceId)));
  },
});

export const queueAssistantPushes = async (
  tx: Db,
  orgId: string,
  rows: Pick<typeof notifications.$inferSelect, 'id' | 'source' | 'kind' | 'userId'>[],
) => {
  if (!config.assistantFirebaseCredentials) return;
  const alerts = rows.filter((row) => row.source === 'core' && messages.has(row.kind));

  if (!alerts.length) return;

  const phones = await tx
    .select({ id: devices.id, userId: devices.userId })
    .from(devices)
    .innerJoin(users, eq(users.id, devices.userId))
    .where(
      and(
        active(),
        inArray(
          devices.userId,
          alerts.map((row) => row.userId),
        ),
      ),
    );

  await assistantPushJob.enqueueAll(
    tx,
    alerts.flatMap((row) =>
      phones
        .filter((phone) => phone.userId === row.userId)
        .map((phone) => ({
          orgId,
          payload: { deviceId: phone.id, notificationId: row.id },
        })),
    ),
  );
};

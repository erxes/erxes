import {
  assistantDevices as devices,
  caller,
  type Db,
  newId,
  notifications,
  savepoint,
  secrets,
  users,
  withOrg,
} from '@erxes/core-db';
import { and, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '~/config';
import { notAllowed } from '~/http/errors';
import { sha256 } from '~/lib/crypto';
import { logger } from '~/logger';
import { openSecret, saveSecret } from '~/modules/secrets/vault';
import { defineJob } from '~/modules/jobs/jobs';
import { deliveryFor } from './delivery';
import { sendAssistantPush } from './firebase';

const messages = new Map([
  ['core.assistant.work', 'An AI employee has an update for you.'],
  ['core.assistant.escalation', 'There’s news about a request for help.'],
  ['core.assistant.limit', 'An AI employee reached its monthly token limit.'],
  ['core.assistant.reply', 'Your Assistant reply is ready.'],
  ['core.automation.message', 'An automation sent you a message.'],
  ['core.automation.failed', 'An automation failed.'],
  ['core.automation.finished', 'An AI workflow finished.'],
]);

export const forgetAssistantSession = (tx: Db, sessionId: string) =>
  tx
    .delete(devices)
    .where(and(eq(devices.sessionId, sessionId), eq(devices.userId, caller('user').userId)));

export const assistantDevice = async (
  tx: Db,
  input: { token: string; enabled: boolean },
  sessionVersion: number | undefined,
  sessionId: string | undefined,
  expiresAt: Date | undefined,
) => {
  const { userId } = caller('user');

  if (sessionVersion === undefined || !sessionId || !expiresAt)
    throw notAllowed('session', 'Sign in to register a phone');
  const tokenDigest = sha256(input.token);

  if (input.enabled) {
    const tokenSecretId = await saveSecret(tx, input.token);
    const row = { userId, sessionVersion, sessionId, expiresAt, tokenSecretId };
    await tx
      .delete(devices)
      .where(and(eq(devices.userId, userId), lt(devices.expiresAt, sql`now()`)));
    await tx
      .insert(devices)
      .values({ ...row, id: newId(), tokenDigest })
      .onConflictDoUpdate({
        target: [devices.orgId, devices.tokenDigest],
        set: {
          ...row,
          id: sql`case when ${devices.userId}=excluded.user_id and ${devices.sessionVersion}=excluded.session_version and ${devices.sessionId}=excluded.session_id then ${devices.id} else excluded.id end`,
        },
      });
  } else {
    await tx
      .delete(devices)
      .where(
        and(
          eq(devices.tokenDigest, tokenDigest),
          eq(devices.userId, userId),
          eq(devices.sessionId, sessionId),
        ),
      );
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
          secret: secrets,
          kind: notifications.kind,
          settings: users.notificationSettings,
        })
        .from(devices)
        .innerJoin(secrets, eq(secrets.id, devices.tokenSecretId))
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
    const result = await sendAssistantPush(openSecret(row.secret), notificationId, message);

    if (result === 'expired')
      await withOrg(orgId, (tx) => tx.delete(devices).where(eq(devices.id, deviceId)));
  },
});

export const queueAssistantPushes = async (
  orgId: string,
  rows: (Pick<typeof notifications.$inferSelect, 'id' | 'source' | 'kind' | 'userId'> & {
    sessionVersion: number | undefined;
  })[],
) => {
  if (!config.assistantFirebaseCredentials) return;
  const alerts = rows.filter((row) => row.source === 'core' && messages.has(row.kind));

  if (!alerts.length) return;

  // A phone queue outage must not undo the inbox, usage accounting or an escalation.
  await savepoint(async (tx) => {
    // Recipients were already checked in bulk. Recheck the live member in the delivery worker.
    const versions = new Map(alerts.map((row) => [row.userId, row.sessionVersion]));

    const phones = await tx
      .select({ id: devices.id, userId: devices.userId, sessionVersion: devices.sessionVersion })
      .from(devices)
      .where(and(gt(devices.expiresAt, sql`now()`), inArray(devices.userId, [...versions.keys()])));

    const byMember = new Map<string, string[]>();

    for (const { id, userId, sessionVersion } of phones) {
      if (versions.get(userId) !== sessionVersion) continue;
      const ids = byMember.get(userId);

      if (ids) ids.push(id);
      else byMember.set(userId, [id]);
    }

    await assistantPushJob.enqueueAll(
      tx,
      alerts.flatMap((row) =>
        (byMember.get(row.userId) ?? []).map((deviceId) => ({
          orgId,
          payload: { deviceId, notificationId: row.id },
        })),
      ),
    );
  }).catch((error: unknown) =>
    logger.warn(
      { err: error, orgId, count: alerts.length },
      'Could not queue Assistant phone notifications',
    ),
  );
};

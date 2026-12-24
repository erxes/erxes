import type { coreContract, NotificationSettings } from '@erxes/core-contract';
import type { InferContractRouterInputs } from '@orpc/contract';
import { CORE_NOTIFICATION_GROUPS } from '@erxes/core-contract';
import {
  caller,
  type Db,
  notifications,
  pluginInstallations,
  plugins,
  users,
} from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { fail } from '~/http/errors';
import type { MemberSettings } from './delivery';
import { mine } from './inbox.service';

/** Plugins that are installed or have notified the member, by name, with their titles. */
const pluginGroups = async (client: Db) => {
  const sources = await client
    .selectDistinct({ source: notifications.source })
    .from(notifications)
    .where(mine());

  const installed = await client
    .select({ name: pluginInstallations.plugin, manifest: plugins.manifest })
    .from(pluginInstallations)
    .innerJoin(plugins, eq(plugins.name, pluginInstallations.plugin))
    .where(eq(pluginInstallations.status, 'active'));

  const titles = new Map(installed.map((row) => [row.name, row.manifest?.title ?? row.name]));

  const names = [
    ...new Set([...installed.map((row) => row.name), ...sources.map((row) => row.source)]),
  ]
    .filter((name) => name !== 'core')
    .toSorted();

  return names.map((name) => ({ name, title: titles.get(name) ?? name }));
};

const storedSettings = async (client: Db, lock: boolean) => {
  const query = client
    .select({ settings: users.notificationSettings })
    .from(users)
    .where(eq(users.id, caller('user').userId))
    .limit(1);

  const [user] = await (lock ? query.for('update') : query);

  return user?.settings ?? {};
};

export const notificationSettings = async (client: Db) =>
  settingsFor(client, await storedSettings(client, false));

/** Core's groups, then each plugin that is installed or has notified the member. */
const settingsFor = async (client: Db, settings: MemberSettings): Promise<NotificationSettings> => {
  return {
    groups: [
      ...CORE_NOTIFICATION_GROUPS.map((group) => ({
        key: group.key,
        label: group.label,
        plugin: false,
        locked: group.key === 'security',
        delivery:
          group.key === 'security'
            ? ('inbox' as const)
            : (settings.groups?.[group.key] ?? group.default),
      })),
      ...(await pluginGroups(client)).map(({ name, title }) => ({
        key: name,
        label: title,
        plugin: true,
        locked: false,
        delivery:
          settings.groups?.[name] ??
          ((settings.muted ?? []).includes(name) ? ('off' as const) : ('inbox' as const)),
      })),
    ],
    email: settings.email !== false,
    browser: settings.browser === true,
  };
};

/**
 * Saves the member's choices. Security can't be turned off. Mutes from
 * before groups become their plugin's setting, and are then dropped.
 */
export const updateNotificationSettings = async (
  client: Db,
  input: InferContractRouterInputs<typeof coreContract>['notifications']['updateSettings'],
) => {
  // Serialize partial updates and preserve groups introduced by a newer API during a rollout.
  const stored = await storedSettings(client, true);
  const current = await settingsFor(client, stored);
  const groups = { ...stored.groups };

  for (const group of current.groups) {
    if (!group.locked) groups[group.key] = group.delivery;
  }

  for (const [key, delivery] of Object.entries(input.groups ?? {})) {
    if (key === 'security') throw fail('ALWAYS_ON', 'Security notifications are always on');
    groups[key] = delivery;
  }

  const next: MemberSettings = {
    groups,
    email: input.email ?? current.email,
    browser: input.browser ?? current.browser,
  };

  await client
    .update(users)
    .set({ notificationSettings: next })
    .where(eq(users.id, caller('user').userId));

  return notificationSettings(client);
};

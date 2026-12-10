import { IconApps } from '@tabler/icons-react';
import type { OptionCard } from '~/components/OptionCards';
import { useSession } from '~/modules/auth/session';
import { type NavApp, useNavApps } from '~/modules/navigation/apps';
import { usePluginText } from '~/modules/plugins/pluginText';
import type { LoadedPluginConfig } from '~/modules/plugins/types';
import { usePlugins } from '~/modules/plugins/usePlugins';

export type PluginCardSlot = keyof LoadedPluginConfig['onboarding'];

type PluginCard = OptionCard<string> & { remote: string; path: string | undefined };

export const MOST_CARDS = 6;

const MOST_APPS = 2;

const belongsTo = (remote: string) => (app: NavApp) =>
  app.id === `plugin:${remote}` || app.id.startsWith(`plugin:${remote}/`);

export const usePluginCards = (slot: PluginCardSlot): PluginCard[] => {
  const { plugins } = usePlugins();
  const { user, permissions } = useSession();
  const apps = useNavApps();
  const text = usePluginText();

  return plugins.flatMap(({ remote, plugin, config }): PluginCard[] => {
    const own = apps.filter(belongsTo(remote));

    const mayUse =
      user.role === 'owner' ||
      permissions.some((action) => action.startsWith(`${plugin ?? config.name}.`));

    const declared = config.onboarding[slot];

    if (slot !== 'businessKinds' && !mayUse) return [];

    if (declared.length > 0) {
      return declared.map(({ key, label, hint, icon }) => ({
        key: `plugin:${remote}:${key}`,
        label: text(config.name, label),
        ...(hint && { hint: text(config.name, hint) }),
        icon: icon ?? config.icon ?? own[0]?.icon ?? IconApps,
        remote,
        path: own[0]?.path,
      }));
    }

    return slot === 'roles'
      ? own
          .slice(0, MOST_APPS)
          .map(({ id, label, icon, path }) => ({ key: id, label, icon, remote, path }))
      : [];
  });
};

const sameLabel = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export const pluginCardsFirst = <C extends OptionCard<string>>(
  pluginCards: C[],
  coreCards: C[],
  most = MOST_CARDS,
) =>
  [...pluginCards, ...coreCards]
    .filter(
      (card, index, all) =>
        all.findIndex(({ key, label }) => key === card.key || sameLabel(label, card.label)) ===
        index,
    )
    .slice(0, most);

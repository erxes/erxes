import { IconApps } from '@tabler/icons-react';
import type { OptionCard } from '~/components/OptionCards';
import { useSession } from '~/modules/auth/session';
import { type NavApp, useNavApps } from '~/modules/navigation/apps';
import { usePluginText } from '~/modules/plugins/pluginText';
import type { LoadedPluginConfig } from '~/modules/plugins/types';
import { usePlugins } from '~/modules/plugins/usePlugins';

export type PluginCardSlot = keyof LoadedPluginConfig['onboarding'];

type PluginCard = OptionCard<string> & { path: string | undefined };

const MOST_CARDS = 6;

const MOST_APPS = 2;

const belongsTo = (remote: string) => (app: NavApp) =>
  app.id === `plugin:${remote}` || app.id.startsWith(`plugin:${remote}/`);

export const usePluginCards = (slot: PluginCardSlot): PluginCard[] => {
  const { plugins } = usePlugins();
  const { permissions } = useSession();
  const apps = useNavApps();
  const text = usePluginText();

  return plugins.flatMap(({ remote, plugin, config }): PluginCard[] => {
    const own = apps.filter(belongsTo(remote));
    const mayUse = permissions.some((action) => action.startsWith(`${plugin ?? config.name}.`));
    const declared = config.onboarding[slot];

    if (slot === 'roles' && !mayUse) return [];

    if (declared.length > 0) {
      return declared.map(({ key, label, hint, icon }) => ({
        key: `plugin:${remote}:${key}`,
        label: text(config.name, label),
        ...(hint && { hint: text(config.name, hint) }),
        icon: icon ?? config.icon ?? own[0]?.icon ?? IconApps,
        path: own[0]?.path,
      }));
    }

    return slot === 'roles'
      ? own.slice(0, MOST_APPS).map(({ id, label, icon, path }) => ({ key: id, label, icon, path }))
      : [];
  });
};

const sameLabel = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export const pluginCardsFirst = (
  pluginCards: OptionCard<string>[],
  coreCards: OptionCard<string>[],
) =>
  [...pluginCards, ...coreCards]
    .filter(
      (card, index, all) =>
        all.findIndex(({ key, label }) => key === card.key || sameLabel(label, card.label)) ===
        index,
    )
    .slice(0, MOST_CARDS);

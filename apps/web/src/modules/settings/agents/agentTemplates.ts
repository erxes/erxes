import type { ApiKeyActions, ApiKeyPlugins } from '@erxes/core-contract';
import { IconFile } from '@tabler/icons-react';
import type { ElementType } from 'react';
import { useTranslation } from 'react-i18next';
import { usePluginText } from '~/modules/plugins/pluginText';
import { usePlugins } from '~/modules/plugins/usePlugins';
import type { KeyPlugin } from '../developer/keys/useKeyPlugins';

/** What an admin starts an agent from: its words, the plugin it serves, what it may read. */
export interface Template {
  /** `<plugin>:<name>`, kept on the agents made from it; none for a blank agent. */
  id: string | null;
  icon: ElementType<{ className?: string; 'aria-hidden'?: boolean }>;
  title: string;
  description: string;
  /** The plugin that offers it, by its name in core; none for a blank agent. */
  plugin: string | null;
  /** The plugin's actions it may use, by name: what members see, never other customers' records. */
  actions: RegExp | null;
  /** It serves the plugin's portal's customers: the new agent starts on its first portal. */
  customers: boolean;
  name: string;
  instructions: string;
}

/**
 * The templates the loaded plugins offer (their `agentTemplates`), in the member's language, then
 * a blank one.
 */
export const useAgentTemplates = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { plugins, loading } = usePlugins();
  const text = usePluginText();

  const offered = plugins.flatMap(({ remote, plugin = remote, config }) =>
    config.agentTemplates.map((template): Template => ({
      id: `${plugin}:${template.name}`,
      icon: template.icon,
      title: text(config.name, template.title),
      description: text(config.name, template.description),
      plugin,
      actions: template.actions,
      customers: template.customers ?? false,
      name: text(config.name, template.agentName),
      instructions: template.instructions,
    })),
  );

  const blank: Template = {
    id: null,
    icon: IconFile,
    title: t('template.blank', 'Blank'),
    description: t(
      'template.blank-description',
      'Your own instructions, and the access you choose.',
    ),
    plugin: null,
    actions: null,
    customers: false,
    name: '',
    instructions: '',
  };

  return { templates: [...offered, blank], loading };
};

/**
 * The template an agent was made from: the one its `<plugin>:<name>` names, or, for an agent made
 * before templates came from plugins, the one by its bare name.
 */
export const templateOf = (templates: Template[], stored: string | null) => {
  if (stored === null) return undefined;

  const named = (id: string | null) =>
    id !== null && (stored.includes(':') ? id === stored : id.endsWith(`:${stored}`));

  return templates.find(({ id }) => named(id));
};

/** The template's access: only the plugin's matching actions, so it reads no one's orders. */
export const templateAccess = (template: Template, plugin: KeyPlugin | undefined) => {
  const plugins: ApiKeyPlugins = {};
  const actions: ApiKeyActions = {};
  const pattern = template.actions;

  const picked = pattern
    ? (plugin?.actions ?? []).filter(({ action }) => pattern.test(action))
    : [];

  if (plugin && picked.length) {
    plugins[plugin.name] = 'write';
    actions[plugin.name] = picked.map(({ action }) => action);
  }

  return { areas: {}, plugins, actions };
};

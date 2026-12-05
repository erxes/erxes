import { paths } from '~/lib/paths';
import { pluginDataFieldsTypes } from './pluginDataFields';
import { pluginName, usePluginText } from './pluginText';
import { usePlugins } from './usePlugins';

/**
 * One link per plugin the member may use that has settings: to its first settings page, which
 * the plugin draws in its own layout, else to the Data model fields of its first record type.
 */
export const usePluginSettingsLinks = () => {
  const { plugins } = usePlugins();
  const text = usePluginText();
  const fieldTypes = pluginDataFieldsTypes(plugins);

  return plugins.flatMap(({ remote, config }) => {
    const fields = fieldTypes.find((entry) => entry.plugin === config.name);
    const to = config.settings[0]?.path ?? (fields && paths.settings.dataFieldsOf(fields.type));

    return to ? [{ remote, to, name: pluginName(text, config.name), icon: config.icon }] : [];
  });
};

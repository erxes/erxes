import { messageOf } from '@erxes/core-contract/client';
import { MultipleSelector } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { pluginTitle, useInstalledPlugins } from './useCatalogContext';

/**
 * Picks installed plugins by name, as a product's "Used by" and a loyalty programme's plugins
 * do. A name no longer installed still shows, so it can be taken off.
 */
export const PluginsSelect = ({
  id,
  value,
  onChange,
  placeholder,
  disabled,
}: {
  id?: string;
  value: string[];
  onChange: (plugins: string[]) => void;
  placeholder: string;
  disabled?: boolean;
}) => {
  const { t } = useTranslation('product');
  const { plugins, error } = useInstalledPlugins();

  return (
    <>
      <MultipleSelector
        id={id}
        value={value.map((name) => ({ value: name, label: pluginTitle(plugins, name) }))}
        onChange={(chosen) => onChange(chosen.map((option) => option.value))}
        options={plugins.map((plugin) => ({ value: plugin.name, label: plugin.title }))}
        disabled={disabled}
        placeholder={placeholder}
        emptyIndicator={
          <p className="p-2 text-center text-sm text-muted-foreground">
            {plugins.length === 0
              ? t('form.no-plugins', 'No apps installed')
              : t('form.all-plugins-chosen', 'Every installed app is chosen')}
          </p>
        }
        hidePlaceholderWhenSelected
      />
      {error && <p className="text-xs text-destructive-text">{messageOf(error)}</p>}
    </>
  );
};

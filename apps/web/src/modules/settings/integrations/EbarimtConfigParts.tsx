import type { EbarimtSettings } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useMutation } from '@tanstack/react-query';
import { Label, Switch } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { DangerSection } from './DangerSection';
import { useIntegrationsSaved } from './useIntegrationsSaved';

export const useRefreshFailed = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });

  return useIntegrationsSaved(t('save-failed', 'Could not save'), undefined, orpc.ebarimt.key());
};

/** Turns a config's receipts on or off, keeping its settings. */
export const ConfigSwitch = ({ config }: { config: EbarimtSettings }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });
  const id = useId();
  const save = useMutation(orpc.ebarimt.updateConfig.mutationOptions(useRefreshFailed()));

  return (
    <span className="flex items-center gap-2 text-sm">
      <Switch
        id={id}
        checked={config.status === 'active'}
        disabled={save.isPending}
        onCheckedChange={(on) => save.mutate({ ...config, status: on ? 'active' : 'disabled' })}
      />
      <Label htmlFor={id} variant="plain">
        {t('active', 'Send receipts')}
      </Label>
    </span>
  );
};

/** Removes a config that sent no receipts, after asking; one that did is turned off instead. */
export const RemoveConfig = ({
  config,
  onRemoved,
}: {
  config: EbarimtSettings;
  onRemoved: () => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.ebarimt' });

  const remove = useMutation(
    orpc.ebarimt.removeConfig.mutationOptions({ ...useRefreshFailed(), onSuccess: onRemoved }),
  );

  return (
    <DangerSection
      title={t('remove-title', 'Remove this config')}
      description={t(
        'remove-description',
        'Only a config that sent no receipts can go. Turn one that did off instead, so its receipts can still be returned.',
      )}
      confirmMessage={t('remove-confirm', 'Remove {{name}}?', { name: config.name })}
      label={t('remove', 'Remove')}
      pending={remove.isPending}
      onConfirm={() => remove.mutate({ id: config.id })}
    />
  );
};

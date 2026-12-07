import {
  API_KEY_AREA_INFO,
  API_KEY_AREAS,
  type ApiKeyAccess,
  type AppConsent,
} from '@erxes/core-contract';
import { useTranslation } from 'react-i18next';
import { OpenedList } from '~/modules/settings/developer/keys/OpenedList';
import { useKeyPlugins } from '~/modules/settings/developer/keys/useKeyPlugins';

export const AppAccess = ({ access }: { access: NonNullable<AppConsent['access']> }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'api-keys.form' });
  const { titleOf } = useKeyPlugins();

  const levelOf = (level: ApiKeyAccess) =>
    level === 'write' ? t('level-write', 'Read & write') : t('read', 'Read');

  return (
    <OpenedList
      items={[
        ...API_KEY_AREAS.flatMap((area) => {
          const level = access.areas[area];

          return level
            ? [
                {
                  name: area,
                  label: t(`area.${area}`, API_KEY_AREA_INFO[area].label),
                  level: levelOf(level),
                },
              ]
            : [];
        }),
        ...Object.entries(access.pluginAccess).map(([name, level]) => ({
          name,
          label: titleOf(name),
          level: levelOf(level),
        })),
      ]}
    />
  );
};

import { IconHome } from '@tabler/icons-react';
import { Select } from 'erxes-ui';
import type { ComponentType, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppearance } from '~/modules/appearance/useAppearance';
import { useNavApps } from '~/modules/navigation/apps';

const HOME = '/';

const Choice = ({
  icon: Icon,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  children: ReactNode;
}) => (
  <span className="flex items-center gap-2">
    <Icon className="size-4 text-muted-foreground" />
    {children}
  </span>
);

export const StartPageChoice = ({ labelledBy }: { labelledBy: string }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'appearance' });
  const { appearance, setAppearance } = useAppearance();
  const apps = useNavApps();
  const picked = apps.find((app) => app.path === appearance.startPage);

  return (
    <Select
      value={picked?.path ?? HOME}
      onValueChange={(next) => setAppearance({ startPage: next === HOME ? null : next })}
    >
      <Select.Trigger aria-labelledby={labelledBy} className="w-60">
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value={HOME}>
          <Choice icon={IconHome}>{t('start-home', 'Home')}</Choice>
        </Select.Item>
        {apps.map((app) => (
          <Select.Item key={app.id} value={app.path}>
            <Choice icon={app.icon}>{app.label}</Choice>
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

import { IconDeviceDesktop, IconMoon, IconSun } from '@tabler/icons-react';
import { type ThemeOption, themeState } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ONBOARDING_NS } from '../i18n';
import { SegmentedPicker } from './SegmentedPicker';

const THEMES = [
  { value: 'light', icon: IconSun },
  { value: 'dark', icon: IconMoon },
  { value: 'system', icon: IconDeviceDesktop },
] as const satisfies readonly { value: ThemeOption; icon: unknown }[];

export const ThemePicker = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const [theme, setTheme] = useAtom(themeState);

  return (
    <SegmentedPicker
      label={t('theme')}
      segments={THEMES.map((option) => ({ ...option, label: t(`theme-${option.value}`) }))}
      picked={theme}
      onPick={setTheme}
    />
  );
};

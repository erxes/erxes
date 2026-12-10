import { IconDeviceDesktop, IconMoon, IconSun } from '@tabler/icons-react';
import { type ThemeOption, themeState } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { ONBOARDING_NS } from '../i18n';

const THEMES = [
  { value: 'light', icon: IconSun },
  { value: 'dark', icon: IconMoon },
  { value: 'system', icon: IconDeviceDesktop },
] as const satisfies readonly { value: ThemeOption; icon: unknown }[];

export const ThemePicker = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const [theme, setTheme] = useAtom(themeState);

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{t('theme')}</legend>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
        {THEMES.map(({ value, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={theme === value}
            onClick={() => setTheme(value)}
            className="flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
          >
            <Icon className="size-4" />
            {t(`theme-${value}`)}
          </button>
        ))}
      </div>
    </fieldset>
  );
};

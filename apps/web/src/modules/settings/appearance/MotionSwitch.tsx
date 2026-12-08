import { Switch } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { resolveFrameStyle } from '~/modules/appearance/frames';
import { useAppearance } from '~/modules/appearance/useAppearance';

/**
 * Lets an animated theme move or hold still. It only matters for a framed layout on a theme
 * with motion; the system's reduced-motion setting stills it either way.
 */
export const MotionSwitch = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'appearance' });
  const { appearance, setAppearance } = useAppearance();
  const id = useId();

  const moving =
    appearance.layout !== 'default' && Boolean(resolveFrameStyle(appearance.frameColor).effect);

  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-4 rounded-lg border p-3">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{t('motion', 'Motion')}</span>
        <span className="block text-sm text-muted-foreground">
          {t(
            'motion-description',
            'Let the aurora drift, the snow and petals fall. Off, the theme holds still.',
          )}
        </span>
      </span>
      <Switch
        id={id}
        checked={appearance.animate}
        disabled={!moving}
        onCheckedChange={(animate) => setAppearance({ animate })}
      />
    </label>
  );
};

import { IconCheck, IconLayoutDashboard, IconRestore } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { IconAction } from '~/modules/assistant/IconAction';
import { useDashboard } from '../context/DashboardProvider';

export const DashboardToolbar = () => {
  const { t } = useTranslation('common', { keyPrefix: 'home.dashboard' });

  const { isEditing, isCustomized, startEditing, cancelEditing, finishEditing, resetLayout } =
    useDashboard();

  if (!isEditing) {
    return (
      // Narrow screens stack the tiles, so there is nothing to arrange there
      <span className="hidden md:inline-flex">
        <IconAction label={t('customize')} onClick={startEditing}>
          <IconLayoutDashboard />
        </IconAction>
      </span>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-foreground/12 bg-background/85 p-1 shadow-sm backdrop-blur-md dark:bg-white/[0.05]">
      {isCustomized && (
        <button
          type="button"
          onClick={resetLayout}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors outline-none hover:bg-foreground/8 hover:text-foreground focus-visible:shadow-focus"
        >
          <IconRestore aria-hidden className="size-3.5" />
          <span>{t('reset')}</span>
        </button>
      )}
      <button
        type="button"
        onClick={cancelEditing}
        className="inline-flex cursor-pointer items-center rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors outline-none hover:bg-foreground/8 hover:text-foreground focus-visible:shadow-focus"
      >
        {t('cancel')}
      </button>
      <button
        type="button"
        onClick={finishEditing}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground shadow-xs transition-opacity outline-none hover:opacity-90 focus-visible:shadow-focus"
      >
        <IconCheck aria-hidden className="size-3.5" />
        <span>{t('done')}</span>
      </button>
    </div>
  );
};

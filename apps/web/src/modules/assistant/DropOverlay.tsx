import { IconUpload } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

/** Over a whole chat, or what else takes files (`label`), while files are dragged onto it. */
export const DropOverlay = ({ shown, label }: { shown: boolean; label?: string }) => {
  const { t } = useTranslation('assistant');

  if (!shown) return null;

  return (
    <div className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/50 bg-background/85 text-sm font-medium backdrop-blur-xs">
      <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary-text">
        <IconUpload aria-hidden className="size-5" />
      </span>
      {label ?? t('attach.drop', 'Drop files to attach them')}
    </div>
  );
};

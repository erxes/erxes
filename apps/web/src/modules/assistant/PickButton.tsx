import { IconPointer } from '@tabler/icons-react';
import { Button, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { PagePicker } from './usePagePicker';

export const PickButton = ({ picker, disabled }: { picker: PagePicker; disabled: boolean }) => {
  const { t } = useTranslation('assistant');
  const label = t('select.start', 'Select part of the page');

  return (
    <IconTip label={label}>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        tone="muted"
        aria-label={label}
        disabled={disabled || picker.full}
        onClick={picker.start}
      >
        <IconPointer className="size-4" />
      </Button>
    </IconTip>
  );
};

import { IconLayoutSidebarRight, IconLayoutSidebarRightFilled } from '@tabler/icons-react';
import { Button, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useSidepanel } from './sidepanelContext';

/** The button in a page's header that opens and closes the panel beside its chat. */
export const SidepanelToggle = () => {
  const { t } = useTranslation('assistant');
  const { active, toggle } = useSidepanel();
  const open = active !== null;
  const label = t('sidepanel.title', 'Side panel');

  return (
    <IconTip label={open ? t('sidepanel.close', 'Close side panel') : label}>
      <Button
        variant="ghost"
        size="icon"
        tone="muted"
        selected={open}
        aria-label={label}
        onClick={toggle}
      >
        {open ? <IconLayoutSidebarRightFilled /> : <IconLayoutSidebarRight />}
      </Button>
    </IconTip>
  );
};

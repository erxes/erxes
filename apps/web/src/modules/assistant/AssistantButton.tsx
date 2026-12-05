import { IconSparkles } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useTranslation } from 'react-i18next';
import { modShortcut } from '~/lib/platform';
import { useCan } from '~/modules/auth/session';
import { CoreTabTooltip } from '~/modules/navigation/CoreTabTooltip';
import { assistantOpenState, assistantUnreadState, wantComposerFocus } from './assistantState';
import { useOnAssistantPage } from './useOnAssistantPage';

export const ASSISTANT_SHORTCUT = modShortcut('J');

const focusPageComposer = () => {
  const box = document.querySelector('#main-content form textarea');

  if (box instanceof HTMLElement) box.focus();
};

const useToggleShortcut = (toggle: () => void) =>
  useHotkeys(['meta+j', 'ctrl+j'], toggle, {
    preventDefault: true,
    enableOnFormTags: true,
    enableOnContentEditable: true,
  });

const AssistantToggle = () => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });
  const [open, setOpen] = useAtom(assistantOpenState);
  const [unread, setUnread] = useAtom(assistantUnreadState);
  const onPage = useOnAssistantPage();

  const toggle = () => {
    setUnread(false);

    if (onPage) {
      focusPageComposer();

      return;
    }

    if (!open) wantComposerFocus();

    setOpen((current) => !current);
  };

  useToggleShortcut(toggle);

  return (
    <CoreTabTooltip
      label={t('assistant-shortcut', 'Assistant ({{shortcut}})', { shortcut: ASSISTANT_SHORTCUT })}
    >
      <Button
        type="button"
        size="icon"
        variant="nav"
        aria-label={t('assistant', 'Assistant')}
        aria-expanded={open && !onPage}
        aria-controls="assistant-panel"
        aria-description={unread ? t('assistant-unread', 'New reply') : undefined}
        className="relative shrink-0"
        onClick={toggle}
      >
        <IconSparkles className="size-4" />
        {unread && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />}
      </Button>
    </CoreTabTooltip>
  );
};

export const AssistantButton = () => {
  const can = useCan();
  const setOpen = useSetAtom(assistantOpenState);
  const allowed = can('assistant.chat');

  useEffect(() => {
    if (!allowed) setOpen(false);
  }, [allowed, setOpen]);

  return allowed ? <AssistantToggle /> : null;
};

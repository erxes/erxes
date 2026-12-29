import type { Notification } from '@erxes/core-contract';
import { useQueryClient } from '@tanstack/react-query';
import { Button, toast } from 'erxes-ui';
import { useEffect, useEffectEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { watchArrivals } from './arrivals';
import { useNotificationText } from './notificationText';
import { useNotificationActions } from './useNotifications';

const AUTOMATION_ALERTS = new Set(['core.automation.finished', 'core.automation.failed']);

/**
 * Rings the bell and shows a foreground toast for high-priority notices and finished or failed
 * automation runs, with a button that opens them. Only the front tab toasts, so several open tabs
 * show it once; a tab in the background leaves it to the desktop popup and the inbox. Those there
 * on page load aren't news.
 */
export const useImportantToasts = () => {
  const client = useQueryClient();
  const navigate = useNavigate();
  const text = useNotificationText();
  const { t } = useTranslation('common', { keyPrefix: 'notifications' });
  const { markRead } = useNotificationActions();

  const show = useEffectEvent((item: Notification) => {
    const isAutomation = item.source === 'core' && AUTOMATION_ALERTS.has(item.kind);

    if (item.priority !== 'high' && !isAutomation) return;

    void import('./bellSound').then(({ playNotificationBell }) => playNotificationBell(item.id));

    if (document.visibilityState !== 'visible') return;

    const { link } = item;

    const isWarning = item.priority === 'high' || item.kind === 'core.automation.failed';

    const shown = toast({
      ...(isWarning ? { variant: 'warning' as const } : {}),
      title: text(item).title,
      description: text(item).body ?? undefined,
      action: link ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            shown.dismiss();
            markRead.mutate({ ids: [item.id] });
            void navigate(link);
          }}
        >
          {t('open', 'Open')}
        </Button>
      ) : undefined,
    });
  });

  useEffect(() => watchArrivals(client, (item) => show(item)), [client]);
};

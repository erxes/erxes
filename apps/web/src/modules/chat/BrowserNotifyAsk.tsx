import { IconBellRinging } from '@tabler/icons-react';
import { Button, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  desktopSupported,
  useBrowserPermission,
} from '~/modules/notifications/useBrowserPermission';
import { useNotificationSettings } from '~/modules/notifications/useNotifications';

/** "Not now", kept per browser: each browser has its own permission to ask for. */
const browserNotifyAskedState = stored({
  key: 'erxes:chat:browser-notify-asked',
  schema: z.boolean(),
  initial: false,
});

/**
 * Asks a member who has browser notifications off, above the conversations, to turn them on, so
 * mentions and direct messages reach them on another tab or app. A browser asks for its
 * permission only from a click, so the card is the click. A browser that blocks this site says where to allow it.
 */
export const BrowserNotifyAsk = () => {
  const { t } = useTranslation('chat');
  const [asked, setAsked] = useAtom(browserNotifyAskedState);
  const { settings, update } = useNotificationSettings();
  const title = t('browser-notify-title', 'Chat notifications');
  const { permission, setBrowser } = useBrowserPermission(update, title);

  // Turned on already: a browser that asks again, or a new one, is allowed in Settings.
  if (asked || !settings || settings.browser || !desktopSupported()) return null;

  const blocked = permission === 'denied';

  return (
    <section
      aria-label={title}
      className="mx-2 mt-2 flex flex-col gap-2 rounded-lg border bg-background p-3"
    >
      <div className="flex gap-2">
        <IconBellRinging aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-medium text-foreground">{title}</h3>
          <p className="text-xs text-muted-foreground">
            {blocked
              ? t(
                  'browser-notify-blocked',
                  'Your browser blocks notifications from this site. Allow them in the site settings, beside the web address.',
                )
              : t(
                  'browser-notify-hint',
                  'Get a browser notification when someone mentions you or sends you a message, even on another tab.',
                )}
          </p>
        </div>
      </div>
      <div className="flex justify-end gap-1">
        <Button size="sm" variant="ghost" onClick={() => setAsked(true)}>
          {t('browser-notify-later', 'Not now')}
        </Button>
        {!blocked && (
          <Button size="sm" disabled={update.isPending} onClick={() => setBrowser(true)}>
            {t('browser-notify-turn-on', 'Turn on')}
          </Button>
        )}
      </div>
    </section>
  );
};

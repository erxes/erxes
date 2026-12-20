import { IconBellRinging } from '@tabler/icons-react';
import { Button, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { useBrowserPermission } from '~/modules/notifications/useBrowserPermission';
import { desktopSupported } from '~/modules/notifications/useDesktopNotifications';
import { useNotificationSettings } from '~/modules/notifications/useNotifications';

/** "Not now", kept per browser: each browser has its own permission to ask for. */
const desktopAskedState = stored({
  key: 'erxes:chat:desktop-asked',
  schema: z.boolean(),
  initial: false,
});

/**
 * Asks once, above the conversations, to turn on desktop notifications, so mentions and direct
 * messages reach the member on another tab or app. A browser asks for its permission only from a
 * click, so the card is the click.
 */
export const DesktopAsk = () => {
  const { t } = useTranslation('chat');
  const [asked, setAsked] = useAtom(desktopAskedState);
  const { settings, update } = useNotificationSettings();

  const { permission, setBrowser } = useBrowserPermission(
    update,
    t('desktop-title', 'Desktop notifications'),
  );

  if (asked || !settings || !desktopSupported() || permission === 'denied') return null;

  if (settings.browser && permission === 'granted') return null;

  return (
    <section
      aria-label={t('desktop-title', 'Desktop notifications')}
      className="mx-2 mt-2 flex flex-col gap-2 rounded-lg border bg-background p-3"
    >
      <div className="flex gap-2">
        <IconBellRinging aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-medium text-foreground">
            {t('desktop-title', 'Desktop notifications')}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t(
              'desktop-hint',
              'Get a popup when someone mentions you or sends you a message, even on another tab.',
            )}
          </p>
        </div>
      </div>
      <div className="flex justify-end gap-1">
        <Button size="sm" variant="ghost" onClick={() => setAsked(true)}>
          {t('desktop-later', 'Not now')}
        </Button>
        <Button size="sm" disabled={update.isPending} onClick={() => setBrowser(true)}>
          {t('desktop-turn-on', 'Turn on')}
        </Button>
      </div>
    </section>
  );
};

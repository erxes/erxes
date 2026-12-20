import { messageOf } from '@erxes/core-contract/client';
import { useToast } from 'erxes-ui';
import { useState } from 'react';
import { desktopSupported } from './useDesktopNotifications';
import type { useNotificationSettings } from './useNotifications';

type SettingsUpdate = ReturnType<typeof useNotificationSettings>['update'];

/**
 * The browser channel's permission, and turning the channel on or off. Turning it on asks the
 * browser first (each browser asks once, and only from a click) and saves it once allowed.
 */
export const useBrowserPermission = (update: SettingsUpdate, failureTitle: string) => {
  const { toast } = useToast();

  const [permission, setPermission] = useState(() =>
    desktopSupported() ? Notification.permission : 'denied',
  );

  const askPermission = async () => {
    try {
      const answer = await Notification.requestPermission();

      setPermission(answer);

      if (answer === 'granted') update.mutate({ browser: true });
    } catch (failure) {
      toast({ variant: 'destructive', title: failureTitle, description: messageOf(failure) });
    }
  };

  const setBrowser = (on: boolean) => {
    if (!on || !desktopSupported() || Notification.permission === 'granted') {
      update.mutate({ browser: on });

      return;
    }

    void askPermission();
  };

  return { permission, setBrowser };
};

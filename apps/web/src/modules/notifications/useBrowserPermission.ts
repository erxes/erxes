import { messageOf } from '@erxes/core-contract/client';
import { useToast } from 'erxes-ui';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import type { useNotificationSettings } from './useNotifications';

type SettingsUpdate = ReturnType<typeof useNotificationSettings>['update'];

export const desktopSupported = () => typeof window !== 'undefined' && 'Notification' in window;

/** The browser's latest answer: asked here, or changed in the site's settings. */
const answerState = atom<NotificationPermission | null>(null);

answerState.onMount = (setAnswer) => {
  if (typeof navigator === 'undefined' || !navigator.permissions) return;

  const watching = new AbortController();

  const watch = async () => {
    const status = await navigator.permissions.query({ name: 'notifications' });

    status.addEventListener(
      'change',
      () => setAnswer(status.state === 'prompt' ? 'default' : status.state),
      { signal: watching.signal },
    );
  };

  // A browser that can't be asked about notifications keeps the answer it gives on load.
  watch().catch(() => undefined);

  return () => watching.abort();
};

/** Whether this browser may show erxes's notifications; an answer given in erxes shows at once. */
export const useNotificationPermission = () => {
  const answer = useAtomValue(answerState);

  return answer ?? (desktopSupported() ? Notification.permission : 'denied');
};

/**
 * The browser channel's permission, and turning the channel on or off. Turning it on asks the
 * browser first (each browser asks once, and only from a click) and saves it once allowed.
 */
export const useBrowserPermission = (update: SettingsUpdate, failureTitle: string) => {
  const { toast } = useToast();
  const permission = useNotificationPermission();
  const setAnswer = useSetAtom(answerState);

  const askPermission = async () => {
    try {
      const answer = await Notification.requestPermission();

      setAnswer(answer);

      if (answer === 'granted') update.mutate({ browser: true });
    } catch (failure) {
      toast({ variant: 'destructive', title: failureTitle, description: messageOf(failure) });
    }
  };

  const setBrowser = (on: boolean) => {
    if (!on || !desktopSupported() || permission === 'granted') {
      update.mutate({ browser: on });

      return;
    }

    void askPermission();
  };

  return { permission, setBrowser };
};

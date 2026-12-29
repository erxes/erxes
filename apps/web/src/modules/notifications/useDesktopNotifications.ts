import type { Notification as InboxItem } from '@erxes/core-contract';
import { paths } from '~/lib/paths';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { readingReply } from '~/modules/assistant/useSeenReply';
import { useChatInFront } from '~/modules/chat/chatState';
import { pluginTranslationsReady } from '~/modules/plugins/pluginText';
import { watchArrivals } from './arrivals';
import { useNotificationText } from './notificationText';
import { useNotificationPermission } from './useBrowserPermission';
import { useNotificationSettings } from './useNotifications';

/** Chat's notifications, and the conversation each is about (`/chat/<id>?thread=`). */
const CHAT_KINDS = new Set([
  'core.chat.mentioned',
  'core.chat.direct',
  'core.chat.agent_reply',
  'core.chat.missed_call',
]);

/** Core's alerts from the assistant and automations, told while the member works in erxes too. */
const isAgentAlert = ({ source, kind }: InboxItem) =>
  source === 'core' && /^core\.(assistant|automation)\./.test(kind);

const chatOf = (item: InboxItem) =>
  CHAT_KINDS.has(item.kind) ? /^\/chat\/([^/?]+)/.exec(item.link ?? '')?.[1] : undefined;

/** One inbox item as a desktop popup. Clicking it runs `open` and closes it, until `signal` aborts. */
const popUp = (
  item: { id: string; title: string; body?: string | null },
  open: () => void,
  signal: AbortSignal,
) => {
  const popup = new Notification(item.title, {
    body: item.body ?? undefined,
    tag: item.id,
    icon: '/favicon.ico',
  });

  popup.addEventListener(
    'click',
    () => {
      open();
      popup.close();
    },
    { signal },
  );

  return popup;
};

/**
 * Desktop notifications (Settings › Notifications › Browser): new inbox items
 * pop up while erxes is in the background: hidden, or visible without the focus, as
 * on a second monitor. Assistant and automation alerts and chat messages from other
 * conversations also pop up in front. The list refetches on the live
 * inbox signal; the tag is the notification's id, so several open tabs show
 * it once. Clicking opens it. Signing out or turning them off closes the open ones.
 */
export const useDesktopNotifications = () => {
  const navigate = useNavigate();
  const client = useQueryClient();
  const { settings } = useNotificationSettings();

  const permission = useNotificationPermission();
  const enabled = Boolean(settings?.browser) && permission === 'granted';

  const { i18n } = useTranslation();
  const text = useNotificationText();
  // The member's language now, not the one in use when the popups were turned on.
  const shown = useEffectEvent(text);

  const inFront = useChatInFront();

  // Whether an arrival is news to the member: one already reading its conversation isn't told.
  const unseen = useEffectEvent((item: InboxItem) => {
    if (document.visibilityState !== 'visible' || !document.hasFocus()) return true;

    if (isAgentAlert(item))
      return (
        item.kind !== 'core.assistant.reply' || !readingReply(item.entityId, item.data['answer'])
      );

    const chat = chatOf(item);

    return chat !== undefined && !inFront(chat);
  });

  // The latest navigate, so moving between pages keeps the popups open.
  const open = useEffectEvent((link: string) => {
    window.focus();
    void navigate(link);
  });

  useEffect(() => {
    if (!enabled) return;

    const popups = new Set<Notification>();
    const clicks = new AbortController();

    const tell = async (item: InboxItem, fromPlugin: boolean) => {
      if (fromPlugin) await pluginTranslationsReady(client, i18n);

      if (clicks.signal.aborted) return;

      popups.add(
        popUp(
          { id: item.id, ...shown(item) },
          () => open(item.link ?? paths.notifications),
          clicks.signal,
        ),
      );
    };

    const unsubscribe = watchArrivals(client, (item) => {
      if (!unseen(item)) return;

      // A popup's words can't change once shown, so a plugin's wait for its translations.
      void tell(item, item.source !== 'core');
    });

    return () => {
      unsubscribe();
      clicks.abort();

      for (const popup of popups) popup.close();
    };
  }, [client, enabled, i18n]);
};

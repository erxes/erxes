import { IconArrowsMaximize, IconPlus } from '@tabler/icons-react';
import { Button, IconTip, Spinner, storedFamily } from 'erxes-ui';
import { useAtom } from 'jotai';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import { wantComposerFocus } from '~/modules/assistant/assistantState';
import { useSession } from '~/modules/auth/session';

const TileChat = lazyNamed(() => import('~/modules/assistant/TileChat'), 'TileChat');

/** The chat Today shows, kept per member so it is still there when they come back. */
const homeChatState = storedFamily({
  key: 'erxes:home:chat',
  schema: z.object({ key: z.string(), threadId: z.string().nullable() }),
  initial: { key: 'first', threadId: null },
});

/** The member's own assistant on Today: they ask, read and answer without leaving the page. */
export const HomeAssistantChat = () => {
  const { t } = useTranslation('assistant');
  const { user } = useSession();
  const [chat, setChat] = useAtom(homeChatState(user.id));

  const newChat = () => {
    wantComposerFocus('tile');
    setChat({ key: crypto.randomUUID(), threadId: null });
  };

  return (
    <section
      aria-label={t('title', 'Assistant')}
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-xs"
    >
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4">
        <div className="flex min-w-0 items-center gap-2">
          <AssistantAvatar size={20} state="idle" />
          <h2 className="truncate text-sm font-semibold">{t('title', 'Assistant')}</h2>
        </div>
        <div className="-mr-2 flex items-center">
          <IconTip label={t('new-chat', 'New chat')}>
            <Button
              variant="ghost"
              size="icon"
              tone="muted"
              aria-label={t('new-chat', 'New chat')}
              onClick={newChat}
            >
              <IconPlus />
            </Button>
          </IconTip>
          <IconTip label={t('expand', 'Open as a page')}>
            <Button
              variant="ghost"
              size="icon"
              tone="muted"
              aria-label={t('expand', 'Open as a page')}
              nativeButton={false}
              render={
                <Link to={chat.threadId ? paths.assistantThread(chat.threadId) : paths.assistant} />
              }
            >
              <IconArrowsMaximize />
            </Button>
          </IconTip>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center">
              <Spinner />
            </div>
          }
        >
          <TileChat
            key={chat.key}
            tab={chat}
            onThreadId={(threadId) => setChat({ ...chat, threadId })}
            onNewChat={newChat}
          />
        </Suspense>
      </div>
    </section>
  );
};

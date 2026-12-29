import { IconArrowsMaximize, IconPlus } from '@tabler/icons-react';
import { IconTip, Spinner, storedFamily } from 'erxes-ui';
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

const ICON_ACTION =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-full border border-transparent text-muted-foreground transition-colors outline-none hover:border-foreground/10 hover:bg-foreground/[0.06] hover:text-foreground focus-visible:shadow-focus';

/** The chat Today shows, kept per member so it is still there when they come back. */
const homeChatState = storedFamily({
  key: 'erxes:home:chat',
  schema: z.object({ key: z.string(), threadId: z.string().nullable() }),
  initial: { key: 'first', threadId: null },
});

/** The member's own assistant studio on Today: guided playbooks, live context and inline chat. */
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
      className="home-studio-panel flex h-full min-w-0 flex-col overflow-hidden rounded-2xl"
    >
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-foreground/[0.06] px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-xl bg-primary/12 ring-1 ring-primary/20">
            <AssistantAvatar size={19} state="idle" />
          </span>
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-semibold tracking-tight text-foreground">
              {t('title', 'Assistant')}
            </h2>
            <span className="hidden rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-2xs font-medium text-primary-text sm:inline-flex">
              {t('studio.role-pill', 'Personal AI')}
            </span>
          </div>
        </div>
        <div className="-mr-1 flex items-center gap-1">
          <IconTip label={t('new-chat', 'New chat')}>
            <button
              type="button"
              aria-label={t('new-chat', 'New chat')}
              onClick={newChat}
              className={ICON_ACTION}
            >
              <IconPlus aria-hidden className="size-4" />
            </button>
          </IconTip>
          <IconTip label={t('expand', 'Open as a page')}>
            <Link
              aria-label={t('expand', 'Open as a page')}
              to={chat.threadId ? paths.assistantThread(chat.threadId) : paths.assistant}
              className={ICON_ACTION}
            >
              <IconArrowsMaximize aria-hidden className="size-4" />
            </Link>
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

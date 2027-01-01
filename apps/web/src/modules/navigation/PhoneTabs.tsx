import {
  IconGridDots,
  IconMessages,
  IconSparkles,
  IconSun,
  type TablerIcon,
} from '@tabler/icons-react';
import { Popover } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { assistantOpenState } from '~/modules/assistant/assistantState';
import { useCan } from '~/modules/auth/session';
import { chatOpenState, useChatNav, useChatShown } from '~/modules/chat/chatState';
import { useUnread } from '~/modules/chat/useUnread';
import { useInbox } from '~/modules/home/useInbox';
import { useNavApps } from './apps';
import { CoreTabAppSwitcher } from './CoreTabAppSwitcher';
import { CoreTabSideContext } from './coreTabSide';
import { countOf } from './countOf';
import { useAppTabs } from './useAppTabs';

const TAB =
  'flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg text-2xs font-medium text-muted-foreground outline-none focus-visible:shadow-focus aria-[current=page]:text-primary-text aria-expanded:text-primary-text';

const Face = ({
  icon: Icon,
  label,
  badge = 0,
  dot = false,
}: {
  icon: TablerIcon;
  label: string;
  /** A count, or a mark that it could not be read. */
  badge?: number | '!';
  dot?: boolean;
}) => (
  <>
    <span className="relative">
      <Icon aria-hidden className="size-5" />
      {badge !== 0 && (
        <span className="absolute -top-1 left-3 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-destructive-text px-1 text-3xs leading-none font-semibold text-background">
          {typeof badge === 'number' ? countOf(badge) : badge}
        </span>
      )}
      {!badge && dot && (
        <span
          aria-hidden
          className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-primary"
        />
      )}
    </span>
    <span className="max-w-full truncate">{label}</span>
  </>
);

const PageTab = ({
  to,
  active,
  onOpen,
  children,
}: {
  to: string;
  active: boolean;
  onOpen: () => void;
  children: ReactNode;
}) => (
  <Link to={to} aria-current={active ? 'page' : undefined} className={TAB} onClick={onOpen}>
    {children}
  </Link>
);

/** A tab that opens something over the page. */
const PressTab = ({ children, ...props }: Omit<ComponentProps<'button'>, 'type' | 'className'>) => (
  <button type="button" {...props} className={TAB}>
    {children}
  </button>
);

/**
 * A phone's way around, at its foot within the thumb's reach: today, the AI team, the member's
 * conversations and the apps. Chat covers the page and leaves these in sight.
 */
export const PhoneTabs = () => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });
  const { pathname } = useLocation();
  const can = useCan();
  const apps = useNavApps();
  const { routeApp, open } = useAppTabs(apps);
  const [chatOpen, setChatOpen] = useAtom(chatOpenState);
  const setAssistantOpen = useSetAtom(assistantOpenState);
  const chatShown = useChatShown();
  const chat = useChatNav();
  const { mentions, unread } = useUnread();
  const today = useInbox();

  const closePanels = () => {
    setChatOpen(false);
    setAssistantOpen(false);
  };

  const openChats = () => {
    // A second press leads from a conversation back to all of them.
    if (chatShown) chat.home();
    else if (!chatOpen) setChatOpen(true);

    setAssistantOpen(false);
  };

  return (
    <nav
      aria-label={t('phone-tabs')}
      className="relative z-10 flex h-14 shrink-0 items-stretch gap-1 border-t bg-sidebar px-1 py-1"
    >
      <PageTab to={paths.home} active={!chatShown && pathname === paths.home} onOpen={closePanels}>
        <Face icon={IconSun} label={t('today')} badge={today.error ? '!' : today.waiting} />
      </PageTab>
      {(can('assistant.chat') || can('team.view')) && (
        <PageTab
          to={paths.aiTeam.root}
          active={!chatShown && pathname.startsWith(paths.aiTeam.root)}
          onOpen={closePanels}
        >
          <Face icon={IconSparkles} label={t('ai-team')} />
        </PageTab>
      )}
      <PressTab aria-expanded={chatShown} aria-controls="chat-dock" onClick={openChats}>
        <Face icon={IconMessages} label={t('chats')} badge={mentions} dot={unread} />
      </PressTab>
      <CoreTabSideContext value="top">
        <CoreTabAppSwitcher
          apps={apps}
          activeId={routeApp?.id}
          onSelect={open}
          onLeave={closePanels}
        >
          <Popover.Trigger
            render={
              <PressTab>
                <Face icon={IconGridDots} label={t('apps-tab')} />
              </PressTab>
            }
          />
        </CoreTabAppSwitcher>
      </CoreTabSideContext>
    </nav>
  );
};

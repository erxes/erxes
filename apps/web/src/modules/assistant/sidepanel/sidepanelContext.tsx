import { useMediaQuery } from 'erxes-ui';
import { useQueryStates } from 'nuqs';
import { createContext, type ReactNode, use, useState } from 'react';
import { CHAT_LINKS } from '../page/usePageChat';
import {
  activeBeside,
  CLOSED,
  FILES_TAB,
  type SidepanelState,
  type SidepanelTab,
  subagentTab,
  tabsBeside,
  withoutTab,
  withTab,
} from './sidepanelTabModel';

/**
 * The side panel of a page's chat: `ownThread`, or else the one in the address. The address names the open sub-agent (`&sub=<conversation>`),
 * so beside the chat its tab follows the address, and the address follows the tab in front.
 */
const useSidepanelState = (ownThread: string | null) => {
  const docked = useMediaQuery('(min-width: 1024px)');
  const [{ thread, sub }, setLinks] = useQueryStates(CHAT_LINKS);
  const threadId = ownThread ?? thread;
  const [kept, setKept] = useState(CLOSED);

  const state =
    docked && threadId !== null && sub !== null ? withTab(kept, subagentTab(threadId, sub)) : kept;

  /** Whether the panel shows the tab: on a narrow screen a session has the chat's place instead. */
  const fits = (tab: SidepanelTab) => docked || tab.kind !== 'subagent';

  const front = activeBeside(state, threadId);
  const active = front && fits(front) ? front : null;
  const tabs = tabsBeside(state, threadId);

  const change = (next: SidepanelState) => {
    const nextFront = activeBeside(next, threadId);

    const nextSub = docked && nextFront?.kind === 'subagent' ? nextFront.conversationId : null;

    setKept(next);

    if (nextSub !== sub) void setLinks({ sub: nextSub }, { history: 'replace' });
  };

  return {
    /** Beside the chat; on a narrower screen the panel is a sheet over it. */
    docked,
    tabs,
    /** The tab in front, or null while the panel is closed. */
    active,
    /** Opens the tab in front. On a narrow screen a sub-agent's session takes the chat's place. */
    show: (tab: SidepanelTab) => {
      if (docked || tab.kind !== 'subagent') {
        change(withTab(state, tab));

        return;
      }

      setKept({ ...state, open: false });
      void setLinks({ thread: tab.threadId, sub: tab.conversationId }, { history: 'push' });
    },
    closeTab: (tabId: string) => change(withoutTab(state, tabId, threadId)),
    close: () => change({ ...state, open: false }),
    /** Closes the panel, or opens it where it was: on the files the first time. */
    toggle: () => {
      if (active) {
        change({ ...state, open: false });

        return;
      }

      const last = activeBeside({ ...state, open: true }, threadId);

      change(withTab(state, last && fits(last) ? last : (tabs.findLast(fits) ?? FILES_TAB)));
    },
  };
};

type Sidepanel = ReturnType<typeof useSidepanelState>;

const SidepanelContext = createContext<Sidepanel | null>(null);

/** Holds a page's side panel, for the chat it sits beside and the button in the page's header. */
export const SidepanelProvider = ({
  threadId = null,
  children,
}: {
  /** The chat's thread, on a page whose address doesn't name it. */
  threadId?: string | null;
  children: ReactNode;
}) => <SidepanelContext value={useSidepanelState(threadId)}>{children}</SidepanelContext>;

export const useSidepanel = () => {
  const sidepanel = use(SidepanelContext);

  if (!sidepanel) throw new Error('A side panel needs a SidepanelProvider above it');

  return sidepanel;
};

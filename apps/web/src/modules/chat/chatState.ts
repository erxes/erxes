import { stored } from 'erxes-ui';
import { atom, useAtom, useAtomValue, useStore } from 'jotai';
import { createContext, use } from 'react';
import { z } from 'zod';
import { assistantOpenState } from '~/modules/assistant/assistantState';
import { pickingState } from '~/modules/assistant/pickerSession';

/** The tabs of a conversation's details; `search` takes their place. */
export const DETAILS_TABS = ['about', 'members', 'shared', 'pinned', 'apps', 'search'] as const;

export type DetailsTab = (typeof DETAILS_TABS)[number];

export const CHAT_WIDTH = { default: 480, max: 1200 };

/** Chat sits beside every page, open or not, so the member's place in it survives a reload. */
export const chatOpenState = stored({
  key: 'erxes:chat:open',
  schema: z.boolean(),
  initial: false,
});

/** Chat over the whole window instead of beside the page, until the member turns it back. */
export const chatFullscreenState = atom(false);

export const chatWidthState = stored({
  key: 'erxes:chat:width',
  schema: z.number(),
  initial: CHAT_WIDTH.default,
});

/** The open conversation, its thread or details, and the file open over those (`fileKey`). */
const ChatView = z.object({
  channelId: z.string().nullable(),
  thread: z.string().nullable(),
  details: z.enum(DETAILS_TABS).nullable(),
  artifact: z.string().nullable(),
});

type ChatView = z.infer<typeof ChatView>;

export interface ChatNav extends ChatView {
  home: () => void;
  openChannel: (channelId: string, thread?: string | null) => void;
  openThread: (thread: string | null) => void;
  showDetails: (details: DetailsTab | null) => void;
  /** Closed, it gives the place back to the thread or details it was opened from. */
  openArtifact: (artifact: string | null) => void;
}

const HOME: ChatView = { channelId: null, thread: null, details: null, artifact: null };

export const chatViewState = stored({ key: 'erxes:chat:view', schema: ChatView, initial: HOME });

/** What moves a conversation on its own page, which its address names; null in the chat panel. */
export const ChatNavContext = createContext<ChatNav | null>(null);

/** Where chat is, and the ways to move in it. */
export const useChatNav = (): ChatNav => {
  const page = use(ChatNavContext);
  const [view, setView] = useAtom(chatViewState);

  return (
    page ?? {
      ...view,
      home: () => setView(HOME),
      openChannel: (channelId, thread = null) => setView({ ...HOME, channelId, thread }),
      openThread: (thread) => setView(({ channelId }) => ({ ...HOME, channelId, thread })),
      showDetails: (details) => setView(({ channelId }) => ({ ...HOME, channelId, details })),
      openArtifact: (artifact) => setView((now) => ({ ...now, artifact })),
    }
  );
};

/**
 * Chat and the assistant share the panel's place: the one opened last shows, and neither while
 * the member selects parts of the page.
 */
export const useChatShown = () => {
  const open = useAtomValue(chatOpenState);
  const assistant = useAtomValue(assistantOpenState);
  const picking = useAtomValue(pickingState) !== null;

  return open && !assistant && !picking;
};

/**
 * Whether the member has conversation `id` in front of them: chat showing it in a focused window.
 * Read when asked, not subscribed, so the layout that asks doesn't redraw as chat opens and closes.
 */
export const useChatInFront = () => {
  const store = useStore();

  return (id: string) =>
    store.get(chatOpenState) &&
    !store.get(assistantOpenState) &&
    store.get(chatViewState).channelId === id &&
    document.hasFocus();
};

import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { applyImmutable } from '@earendil-works/chord/delta';
import {
  ConversationTranscript,
  type EntryLoader,
  type TranscriptView,
} from '@earendil-works/pi-durable';
import type { AssistantWatchEvent } from '@erxes/core-contract';
import {
  experimental_streamedQuery as streamedQuery,
  type QueryClient,
  queryOptions,
  skipToken,
  useQuery,
} from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { orpc } from '@erxes/core-contract/client';
import { liveOptions } from '~/lib/live';
import type { AssistantTab } from './assistantState';
import { agentRefOf, useChatAgent } from './chatAgent';

/** How soon to watch again after the server ends a watch: it went idle, or another server runs it. */
const REWATCH_MS = 1500;

const HISTORY_PAGE = 100;

type View = Extract<AssistantWatchEvent, { value: unknown }>['value'];

const follow = (view: View | null, event: AssistantWatchEvent) => {
  if ('value' in event) return event.value;

  return view && applyImmutable(view, event.ops);
};

export const threadTitle = (
  thread: { title: string | null } | undefined,
  t: TFunction<'assistant'>,
) => thread?.title ?? t('untitled', 'Untitled conversation');

export const useThread = (threadId: string | null) =>
  useQuery(
    orpc.assistant.thread.queryOptions({
      input: threadId ? { id: threadId } : skipToken,
      ...liveOptions(['assistant'], false),
    }),
  );

/** A tab's title, and the agent it talks to; a blank agent tab is named after the agent. */
export const useTabTitle = (tab: AssistantTab) => {
  const { t } = useTranslation('assistant');
  const thread = useThread(tab.threadId).data;
  const agent = useChatAgent(agentRefOf(thread, tab));
  const blank = agent?.name ?? t('new-chat', 'New chat');

  return {
    title: tab.threadId === null ? blank : threadTitle(thread, t),
    thread,
    pinned: thread?.pinned === true,
    agent,
  };
};

/** A thread's own conversation, or with `conversationId` one of its sub-agents'. */
const inputOf = (threadId: string, conversationId: number | undefined) => ({
  id: threadId,
  ...(conversationId !== undefined && { conversationId }),
});

const loaderOf =
  (threadId: string, conversationId: number | undefined): EntryLoader =>
  async (query, limit, context) => {
    const page = await orpc.assistant.entries.call(
      { ...inputOf(threadId, conversationId), ...query, limit },
      context.abortSignal ? { signal: context.abortSignal } : {},
    );

    return page.more ? { items: page.entries, next: {} } : { items: page.entries };
  };

export interface Followed {
  window: View;
  history: ConversationTranscript;
  view: TranscriptView;
}

const followed = (loader: EntryLoader) => (data: Followed | null, event: AssistantWatchEvent) => {
  const window = follow(data?.window ?? null, event);

  if (!window) return data;

  const history = data?.history ?? new ConversationTranscript(loader, { pageSize: HISTORY_PAGE });

  return { window, history, view: history.merge(window) };
};

/**
 * The conversation as the server commits it: the view, changed by each event, watched again
 * while the panel shows it. Leaving aborts the watch.
 */
export const conversationOptions = (threadId: string | null, conversationId?: number) =>
  queryOptions({
    queryKey: orpc.assistant.watch.key({ input: inputOf(threadId ?? '', conversationId) }),
    queryFn: threadId
      ? streamedQuery<AssistantWatchEvent, Followed | null>({
          streamFn: ({ signal }) =>
            orpc.assistant.watch.call(inputOf(threadId, conversationId), { signal }),
          refetchMode: 'append',
          reducer: followed(loaderOf(threadId, conversationId)),
          initialValue: null,
        })
      : skipToken,
    meta: { live: [] },
    refetchInterval: (query) => (query.state.status === 'error' ? false : REWATCH_MS),
    refetchIntervalInBackground: true,
  });

const EMPTY_VIEW = { entries: [], docs: {} };

export const shownView = (data: Followed | null | undefined) =>
  data
    ? {
        entries: data.view.items.flatMap((item) => (item.kind === 'entry' ? [item.entry] : [])),
        docs: data.view.docs,
      }
    : EMPTY_VIEW;

const isWhole = (view: TranscriptView) => view.items.every((item) => item.kind === 'entry');

const loadPage = (history: ConversationTranscript, view: TranscriptView) => {
  const gap = view.items.find((item) => item.kind === 'gap');

  return gap?.kind === 'gap'
    ? history.fillGap(gap, BACKGROUND_CONTEXT)
    : history.loadEarlier(BACKGROUND_CONTEXT);
};

const loadAll = async (
  history: ConversationTranscript,
  view: TranscriptView,
): Promise<TranscriptView> =>
  isWhole(view) ? view : loadAll(history, await loadPage(history, view));

const loadInto = async (
  client: QueryClient,
  { queryKey }: ReturnType<typeof conversationOptions>,
  load: (history: ConversationTranscript, view: TranscriptView) => Promise<TranscriptView>,
) => {
  const data = client.getQueryData(queryKey);

  if (!data) return null;

  await load(data.history, data.view);

  return (
    client.setQueryData(queryKey, (current) =>
      current ? { ...current, view: current.history.merge(current.window) } : current,
    ) ?? null
  );
};

export const loadMoreHistory = (client: QueryClient, threadId: string, conversationId?: number) =>
  loadInto(client, conversationOptions(threadId, conversationId), loadPage);

export const loadWholeHistory = (client: QueryClient, threadId: string) =>
  loadInto(client, conversationOptions(threadId), loadAll);

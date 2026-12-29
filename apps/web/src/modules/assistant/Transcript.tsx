import { IconAlertTriangle, IconArrowDown } from '@tabler/icons-react';
import { Button, cn, Spinner } from 'erxes-ui';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AssistantTurn, type TranscriptActions } from './AssistantTurn';
import { OUTGOING, type TranscriptMessage } from './transcriptRows';
import { UserMessage } from './UserMessage';

export { type TranscriptActions, WorkingRow } from './AssistantTurn';

export interface TranscriptHistory {
  more: boolean;
  loading: boolean;
  failed: boolean;
  load: () => void;
}

const NEAR_TOP_PX = 320;

const LatestButton = ({ onClick }: { onClick: () => void }) => {
  const { t } = useTranslation('assistant');

  return (
    <div
      className="absolute bottom-3 left-1/2 -translate-x-1/2 animate-appear rounded-full bg-background/80 shadow-md backdrop-blur-md"
      style={{ '--appear-y': '8px', '--appear-easing': 'var(--ease-out-quint)' }}
    >
      <Button variant="outline" size="sm" onClick={onClick}>
        <IconArrowDown className="size-3.5" />
        {t('latest', 'Latest')}
      </Button>
    </div>
  );
};

const EarlierRow = ({ history }: { history: TranscriptHistory }) => {
  const { t } = useTranslation('assistant');

  if (history.failed) {
    return (
      <li className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <IconAlertTriangle className="size-4 text-destructive" />
        {t('earlier-failed', 'Earlier messages did not load')}
        <Button variant="outline" size="sm" onClick={history.load}>
          {t('retry', 'Try again')}
        </Button>
      </li>
    );
  }

  if (history.loading) {
    return (
      <li
        className="flex justify-center"
        aria-label={t('loading-earlier', 'Loading earlier messages')}
      >
        <Spinner />
      </li>
    );
  }

  return null;
};

interface Anchor {
  row: string;
  offset: number;
}

const offsetOf = (scroller: Element, element: Element) =>
  element.getBoundingClientRect().top - scroller.getBoundingClientRect().top;

const rowsIn = (list: Element | null) => [...(list?.querySelectorAll('[data-row]') ?? [])];

const anchorIn = (scroller: Element, list: Element | null): Anchor | null => {
  const top = scroller.getBoundingClientRect().top;
  const shown = rowsIn(list).find((element) => element.getBoundingClientRect().bottom > top);
  const row = shown?.getAttribute('data-row');

  return shown && row ? { row, offset: offsetOf(scroller, shown) } : null;
};

const rowOf = (list: Element | null, anchor: Anchor) =>
  rowsIn(list).find((element) => element.getAttribute('data-row') === anchor.row);

const useFollowBottom = (messages: TranscriptMessage[], history: TranscriptHistory | undefined) => {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const pinned = useRef(true);
  const top = useRef(0);
  const anchor = useRef<Anchor | null>(null);
  const keys = useRef<string[]>([]);
  const lastSeen = useRef<string | undefined>(undefined);
  const asked = messages.findLast((message) => message.role === 'user')?.key;
  const [away, setAway] = useState(false);

  useLayoutEffect(() => {
    keys.current = messages.map((message) => message.key);
  });

  useEffect(() => {
    const element = scroller.current;
    const content = list.current;

    if (!element || !content) return undefined;

    const follow = new ResizeObserver(() => {
      if (pinned.current) element.scrollTop = element.scrollHeight;
    });

    follow.observe(content);
    follow.observe(element);

    return () => follow.disconnect();
  }, []);

  useEffect(() => {
    const element = scroller.current;
    const was = lastSeen.current;
    const before = was === undefined ? -1 : keys.current.indexOf(was);

    const appended =
      was === undefined || (before >= 0 && keys.current.indexOf(asked ?? '') > before);

    if (!element || !asked || !appended) return;

    pinned.current = true;
    element.scrollTop = element.scrollHeight;
  }, [asked]);

  useEffect(() => {
    lastSeen.current = keys.current.at(-1);
  });

  const loadNearTop = (element: HTMLDivElement) => {
    if (!history?.more || history.loading || history.failed) return;

    if (element.scrollTop > NEAR_TOP_PX) return;

    anchor.current = pinned.current ? null : anchorIn(element, list.current);
    history.load();
  };

  useLayoutEffect(() => {
    const element = scroller.current;
    const held = anchor.current;
    const row = held && rowOf(list.current, held);

    if (!element || !held) return;

    if (row) {
      element.scrollTop += offsetOf(element, row) - held.offset;
      top.current = element.scrollTop;
    }

    if (!history?.loading) anchor.current = null;
  });

  useEffect(() => {
    if (scroller.current) loadNearTop(scroller.current);
  });

  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    const gap = element.scrollHeight - element.scrollTop - element.clientHeight;

    if (element.scrollTop < top.current && gap > 1) pinned.current = false;
    else if (gap < 48) pinned.current = true;

    top.current = element.scrollTop;
    setAway(gap > 240);

    const row = anchor.current && rowOf(list.current, anchor.current);

    if (anchor.current && row) anchor.current.offset = offsetOf(element, row);

    loadNearTop(element);
  };

  const toLatest = () => {
    pinned.current = true;
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  };

  return { scroller, list, onScroll, away, toLatest };
};

export const Transcript = ({
  messages,
  actions,
  footer,
  history,
  under,
}: {
  messages: TranscriptMessage[];
  actions: TranscriptActions;
  footer?: React.ReactNode;
  history?: TranscriptHistory;
  /** What a reply carries beside its text, drawn under it, by the message's key. */
  under?: Record<string, React.ReactNode>;
}) => {
  const { scroller, list, onScroll, away, toLatest } = useFollowBottom(messages, history);

  return (
    <div className="@container/chat relative flex min-h-0 flex-1 flex-col">
      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
        <ol ref={list} className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-5 pb-8">
          {history && <EarlierRow history={history} />}
          {messages.map((message, index) => (
            <li
              key={message.key}
              data-row={message.role === 'user' ? message.key : undefined}
              // A sent message came in as it was sent; the server's copy takes its place quietly.
              className={cn(
                (message.role === 'assistant' || message.key === OUTGOING) &&
                  'animate-in fade-in slide-in-from-bottom-1',
              )}
            >
              {message.role === 'user' ? (
                <UserMessage parts={message.parts} postedBy={message.postedBy} />
              ) : (
                <AssistantTurn
                  message={message}
                  last={index === messages.length - 1}
                  actions={actions}
                />
              )}
              {under?.[message.key]}
            </li>
          ))}
          {footer && <li>{footer}</li>}
        </ol>
      </div>
      {away && <LatestButton onClick={toLatest} />}
    </div>
  );
};

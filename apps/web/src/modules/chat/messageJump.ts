import { atom, useAtom, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import type { useMessages } from './useChat';

/** The message a conversation is brought to: a search result, or the one a quote is of. */
const jumpState = atom<{ channelId: string; id: string } | null>(null);

/** How long the message stays lit once it is reached. */
const LIT_MS = 2400;

/** How far back it is looked for: this many pages of 50. */
const MAX_PAGES = 60;

export const useJumpToMessage = () => useSetAtom(jumpState);

/** Loads older messages until the one asked for is there, then shows it. Answers its id. */
export const useJumpTarget = (
  channelId: string,
  ids: string[],
  { data, hasNextPage, isFetching, fetchNextPage }: ReturnType<typeof useMessages>,
) => {
  const [jump, setJump] = useAtom(jumpState);
  const id = jump?.channelId === channelId ? jump.id : null;
  const here = id !== null && ids.includes(id);
  const looking = id !== null && !here && data !== undefined && !isFetching;
  const older = hasNextPage && (data?.pages.length ?? 0) < MAX_PAGES;

  useEffect(() => {
    if (!looking) return;

    if (older) void fetchNextPage();
    else setJump(null);
  }, [looking, older, fetchNextPage, setJump]);

  useEffect(() => {
    if (!id || !here) return undefined;

    document.querySelector(`#message-${CSS.escape(id)}`)?.scrollIntoView({ block: 'center' });

    const done = setTimeout(() => setJump(null), LIT_MS);

    return () => clearTimeout(done);
  }, [id, here, setJump]);

  return id;
};

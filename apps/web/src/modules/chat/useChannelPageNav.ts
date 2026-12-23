import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { useNavigate, useParams } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { type ChatNav, DETAILS_TABS } from './chatState';

/**
 * Moves in a channel on its own page: the address has the channel, and its open thread
 * (`?thread=<id>`) or details (`?details=members`). The chat panel beside it keeps its own place.
 */
export const useChannelPageNav = (directId?: string): ChatNav => {
  const { channelId = null } = useParams();
  const navigate = useNavigate();

  // Employee pages reserve "thread" for Assistant links.
  const [{ thread, details }, setView] = useQueryStates(
    {
      thread: parseAsString,
      details: parseAsStringLiteral(DETAILS_TABS),
    },
    { urlKeys: { thread: directId ? 'reply' : 'thread' } },
  );

  return {
    channelId: directId ?? channelId,
    thread,
    details,
    home: () => void navigate(paths.home),
    openChannel: (id, threadId = null) => void navigate(paths.channel(id, threadId)),
    openThread: (threadId) => void setView({ thread: threadId, details: null }),
    showDetails: (tab) => void setView({ thread: null, details: tab }),
  };
};

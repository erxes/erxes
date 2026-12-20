import { useSetAtom } from 'jotai';
import { useQueryState } from 'nuqs';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { paths } from '~/lib/paths';
import { assistantOpenState } from '~/modules/assistant/assistantState';
import { chatOpenState, useChatNav } from './chatState';

/**
 * `/chat/:channelId?thread=`, the address a mention's notification links to: opens that
 * conversation in the chat panel, then goes back to the page the member was on (home when they
 * came from outside erxes).
 */
export const ChatLink = () => {
  const { channelId } = useParams();
  const [thread] = useQueryState('thread');
  const { key } = useLocation();
  const navigate = useNavigate();
  const { openChannel } = useChatNav();
  const setOpen = useSetAtom(chatOpenState);
  const setAssistantOpen = useSetAtom(assistantOpenState);
  // Once: going back twice would leave the page the member came from.
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;

    done.current = true;

    if (channelId) openChannel(channelId, thread);

    setAssistantOpen(false);
    setOpen(true);

    if (key === 'default') void navigate(paths.home, { replace: true });
    else void navigate(-1);
  }, [channelId, thread, key, navigate, openChannel, setOpen, setAssistantOpen]);

  return null;
};

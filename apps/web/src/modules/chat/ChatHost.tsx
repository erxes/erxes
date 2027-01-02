import { useAtomValue } from 'jotai';
import { Suspense, useState } from 'react';
import { CrashBoundary } from '~/components/CrashBoundary';
import { i18n } from '~/i18n';
import { lazyNamed } from '~/lib/lazyNamed';
import { DockLoading } from '~/modules/side-panel/DockLoading';
import { chatWidthState, useChatShown } from './chatState';
import { SectionJump } from './sectionJump';

// Chat's words load beside its code: its system lines and setup steps are keys, not English. The
// assistant's come too, for picking a part of the page.
const ChatDock = lazyNamed(async () => {
  const [dock] = await Promise.all([
    import('./ChatDock'),
    i18n.loadNamespaces(['chat', 'assistant']),
  ]);

  return dock;
}, 'ChatDock');

const CallHost = lazyNamed(async () => {
  const [host] = await Promise.all([import('./calls/CallHost'), i18n.loadNamespaces('chat')]);

  return host;
}, 'CallHost');

/**
 * Chat's panel over every page, loaded the first time it opens and kept while it is closed; calls,
 * which ring wherever the member is; and the part of a page opened from chat, found once its page
 * draws it.
 */
export const ChatHost = () => (
  <>
    <SectionJump />
    <ChatPanel />
    <CrashBoundary scope="page">
      <Suspense fallback={null}>
        <CallHost />
      </Suspense>
    </CrashBoundary>
  </>
);

const ChatPanel = () => {
  const open = useChatShown();
  const width = useAtomValue(chatWidthState);
  const [loaded, setLoaded] = useState(open);

  if (open && !loaded) setLoaded(true);

  if (!loaded) return null;

  return (
    <CrashBoundary scope="page">
      <Suspense fallback={open && <DockLoading width={width} />}>
        <ChatDock open={open} />
      </Suspense>
    </CrashBoundary>
  );
};

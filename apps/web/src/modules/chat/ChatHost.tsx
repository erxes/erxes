import { Spinner } from 'erxes-ui';
import { Suspense, useState } from 'react';
import { CrashBoundary } from '~/components/CrashBoundary';
import { i18n } from '~/i18n';
import { lazyNamed } from '~/lib/lazyNamed';
import { useChatShown } from './chatState';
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

/**
 * Chat's panel over every page, loaded the first time it opens and kept while it is closed; and
 * the part of a page opened from chat, found once its page draws it.
 */
export const ChatHost = () => (
  <>
    <SectionJump />
    <ChatPanel />
  </>
);

const ChatPanel = () => {
  const open = useChatShown();
  const [loaded, setLoaded] = useState(open);

  if (open && !loaded) setLoaded(true);

  if (!loaded) return null;

  return (
    <CrashBoundary scope="page">
      <Suspense
        fallback={
          open && (
            <div className="absolute top-12 right-2 bottom-2 z-30 flex w-md items-center justify-center rounded-xl border bg-background shadow-xl max-md:hidden">
              <Spinner />
            </div>
          )
        }
      >
        <ChatDock open={open} />
      </Suspense>
    </CrashBoundary>
  );
};

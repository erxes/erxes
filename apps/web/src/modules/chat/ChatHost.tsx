import { Spinner } from 'erxes-ui';
import { Suspense, useState } from 'react';
import { CrashBoundary } from '~/components/CrashBoundary';
import { i18n } from '~/i18n';
import { lazyNamed } from '~/lib/lazyNamed';
import { useChatShown } from './ChatButton';

// Chat's words load beside its code: its system lines and setup steps are keys, not English.
const ChatDock = lazyNamed(async () => {
  const [dock] = await Promise.all([import('./ChatDock'), i18n.loadNamespaces('chat')]);

  return dock;
}, 'ChatDock');

/** Chat's panel over every page, loaded the first time it opens and kept while it is closed. */
export const ChatHost = () => {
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

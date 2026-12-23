import { Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { Suspense, useState } from 'react';
import { CrashBoundary } from '~/components/CrashBoundary';
import { lazyNamed } from '~/lib/lazyNamed';
import { useCan } from '~/modules/auth/session';
import { assistantOpenState, assistantTuckedState } from './assistantState';
import { PageActionHost } from './PageActionHost';
import { pickingState } from './pickerSession';
import { useOnAssistantPage } from './useOnAssistantPage';

const AssistantPanel = lazyNamed(() => import('./AssistantPanel'), 'AssistantPanel');

export const AssistantHost = () => {
  const onPage = useOnAssistantPage();
  const tucked = useAtomValue(assistantTuckedState);
  const picking = useAtomValue(pickingState) !== null;
  const open = useAtomValue(assistantOpenState) && !onPage && !tucked && !picking;
  const allowed = useCan()('assistant.chat');
  const [loaded, setLoaded] = useState(open);

  if (open && !loaded) setLoaded(true);

  if (!allowed) return null;

  if (!loaded) return <PageActionHost />;

  return (
    <CrashBoundary scope="page">
      <PageActionHost />
      <Suspense
        fallback={
          open && (
            <div className="absolute top-12 right-2 bottom-2 z-30 flex w-md items-center justify-center rounded-xl border bg-background shadow-xl max-md:hidden">
              <Spinner />
            </div>
          )
        }
      >
        <AssistantPanel open={open} />
      </Suspense>
    </CrashBoundary>
  );
};

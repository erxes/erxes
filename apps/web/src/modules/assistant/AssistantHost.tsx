import { useAtomValue } from 'jotai';
import { Suspense, useState } from 'react';
import { CrashBoundary } from '~/components/CrashBoundary';
import { lazyNamed } from '~/lib/lazyNamed';
import { useCan } from '~/modules/auth/session';
import { DockLoading } from '~/modules/side-panel/DockLoading';
import { assistantOpenState, assistantTuckedState, assistantWidthState } from './assistantState';
import { PageActionHost } from './PageActionHost';
import { pickingState } from './pickerSession';
import { useOnAssistantPage } from './useOnAssistantPage';

const AssistantPanel = lazyNamed(() => import('./AssistantPanel'), 'AssistantPanel');

export const AssistantHost = () => {
  const onPage = useOnAssistantPage();
  const tucked = useAtomValue(assistantTuckedState);
  const picking = useAtomValue(pickingState) !== null;
  const open = useAtomValue(assistantOpenState) && !onPage && !tucked && !picking;
  const width = useAtomValue(assistantWidthState);
  const allowed = useCan()('assistant.chat');
  const [loaded, setLoaded] = useState(open);

  if (open && !loaded) setLoaded(true);

  if (!allowed) return null;

  if (!loaded) return <PageActionHost />;

  return (
    <CrashBoundary scope="page">
      <PageActionHost />
      <Suspense fallback={open && <DockLoading width={width} />}>
        <AssistantPanel open={open} />
      </Suspense>
    </CrashBoundary>
  );
};

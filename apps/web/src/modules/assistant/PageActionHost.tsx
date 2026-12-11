import { lazy, Suspense, useState } from 'react';
import { usePendingPageAction } from './pageActionQueue';

const PageActions = lazy(() =>
  import('./PageActions').then((module) => ({ default: module.PageActions })),
);

/** Loads the page action runner with the first action the assistant asks for. */
export const PageActionHost = () => {
  const pending = usePendingPageAction();
  const [armed, setArmed] = useState(false);

  if (pending && !armed) setArmed(true);

  return armed ? (
    <Suspense>
      <PageActions />
    </Suspense>
  ) : null;
};

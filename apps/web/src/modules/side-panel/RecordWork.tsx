import { Suspense } from 'react';
import { lazyNamed } from '~/lib/lazyNamed';

const AgentWork = lazyNamed(() => import('~/modules/assistant/works/AgentWork'), 'AgentWork');

/** What an AI employee does on a record, over its fields. */
export const RecordWork = (record: { type: string; id: string }) => (
  <div className="px-4 empty:hidden">
    <Suspense fallback={null}>
      <AgentWork {...record} />
    </Suspense>
  </div>
);

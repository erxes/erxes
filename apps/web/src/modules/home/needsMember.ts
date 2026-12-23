import type { AssistantWorkGiven } from '@erxes/core-contract';

/** A question or a failure takes the member; the rest is news. */
export const needsMember = (work: AssistantWorkGiven) =>
  work.status === 'needs_you' || work.status === 'blocked';

import type { ChangeDecision } from '@erxes/core-contract';

/** What a work's question offers when it asks to approve a change, in the order of its decisions. */
export const APPROVAL_OPTIONS = ['Approve', 'Always allow', 'Decline'] as const;

const DECISIONS: Record<(typeof APPROVAL_OPTIONS)[number], ChangeDecision> = {
  Approve: 'approve',
  'Always allow': 'always',
  Decline: 'decline',
};

/** An answer in someone's own words approves nothing: the AI employee reads it instead. */
export const decisionOf = (answer: string): ChangeDecision => {
  const option = APPROVAL_OPTIONS.find((each) => each === answer);

  return option ? DECISIONS[option] : 'decline';
};

import type { AssistantThreadPurpose } from '@erxes/core-contract';
import { useCan, useSession } from '~/modules/auth/session';

interface OnboardingFlow {
  owner: boolean;
  purpose: AssistantThreadPurpose | undefined;
  start: 'ask-start' | 'ask-start-member';
  working: 'setting-up' | 'member-setting-up';
  ready: 'set-up' | 'member-set-up';
}

const OWNER_FLOW: OnboardingFlow = {
  owner: true,
  purpose: undefined,
  start: 'ask-start',
  working: 'setting-up',
  ready: 'set-up',
};

const MEMBER_FLOW: OnboardingFlow = {
  owner: false,
  purpose: 'member-welcome',
  start: 'ask-start-member',
  working: 'member-setting-up',
  ready: 'member-set-up',
};

export const useOnboardingFlow = () =>
  useSession().user.role === 'owner' ? OWNER_FLOW : MEMBER_FLOW;

export const useCanTalkToAi = () => {
  const { owner } = useOnboardingFlow();
  const can = useCan();

  return owner || can('assistant.chat');
};

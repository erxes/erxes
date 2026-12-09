import type { AssistantThreadPurpose } from '@erxes/core-contract';
import { useCan, useSession } from '~/modules/auth/session';
import { BUSINESS_KINDS, ROLES } from './setup/basicsChoices';

interface OnboardingFlow {
  owner: boolean;
  purpose: AssistantThreadPurpose | undefined;
  start: 'ask-start' | 'ask-start-member';
  who: { title: 'basics-kind' | 'basics-role'; choices: typeof BUSINESS_KINDS };
  focus: 'basics-focus' | 'basics-member-focus';
  working: 'setting-up' | 'member-setting-up';
  ready: 'set-up' | 'member-set-up';
}

const OWNER_FLOW: OnboardingFlow = {
  owner: true,
  purpose: undefined,
  start: 'ask-start',
  who: { title: 'basics-kind', choices: BUSINESS_KINDS },
  focus: 'basics-focus',
  working: 'setting-up',
  ready: 'set-up',
};

const MEMBER_FLOW: OnboardingFlow = {
  owner: false,
  purpose: 'member-welcome',
  start: 'ask-start-member',
  who: { title: 'basics-role', choices: ROLES },
  focus: 'basics-member-focus',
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

import { useCan, useSession } from '~/modules/auth/session';
import { BUSINESS_KINDS, ROLES } from './setup/basicsChoices';
import type { PluginCardSlot } from './setup/pluginChoices';
import type { OnboardingStep } from './state/onboardingState';

type StepLabel =
  | 'step-profile'
  | 'step-kind'
  | 'step-role'
  | 'step-start'
  | 'step-team'
  | 'step-updates';

interface OnboardingFlow {
  owner: boolean;
  steps: readonly OnboardingStep[];
  labels: Record<OnboardingStep, StepLabel>;
  who: {
    title: 'basics-kind' | 'basics-role';
    choices: typeof BUSINESS_KINDS;
    memory: 'business_profile' | 'member_profile';
    slot: PluginCardSlot;
  };
}

const OWNER_FLOW: OnboardingFlow = {
  owner: true,
  steps: ['profile', 'who', 'start', 'last'],
  labels: {
    profile: 'step-profile',
    who: 'step-kind',
    start: 'step-start',
    last: 'step-team',
  },
  who: {
    title: 'basics-kind',
    choices: BUSINESS_KINDS,
    memory: 'business_profile',
    slot: 'businessKinds',
  },
};

const MEMBER_WHO: OnboardingFlow['who'] = {
  title: 'basics-role',
  choices: ROLES,
  memory: 'member_profile',
  slot: 'roles',
};

const MEMBER_LABELS: OnboardingFlow['labels'] = {
  profile: 'step-profile',
  who: 'step-role',
  start: 'step-start',
  last: 'step-updates',
};

const MEMBER_FLOW: OnboardingFlow = {
  owner: false,
  steps: ['profile', 'who', 'start', 'last'],
  labels: MEMBER_LABELS,
  who: MEMBER_WHO,
};

const MEMBER_WITHOUT_CHAT_FLOW: OnboardingFlow = {
  owner: false,
  steps: ['profile', 'start', 'last'],
  labels: MEMBER_LABELS,
  who: MEMBER_WHO,
};

export const useOnboardingFlow = () => {
  const can = useCan();

  if (useSession().user.role === 'owner') return OWNER_FLOW;

  return can('assistant.chat') ? MEMBER_FLOW : MEMBER_WITHOUT_CHAT_FLOW;
};

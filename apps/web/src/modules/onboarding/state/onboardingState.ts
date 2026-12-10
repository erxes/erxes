import { storedFamily } from 'erxes-ui';
import { z } from 'zod';
import { useSession } from '~/modules/auth/session';
import { NOTHING_PICKED } from '../setup/basicsChoices';

const ONBOARDING_STEPS = ['profile', 'who', 'start', 'last'] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const onboardingStepState = storedFamily({
  key: 'erxes:onboarding:step',
  schema: z.enum(ONBOARDING_STEPS),
  initial: 'profile',
});

export const onboardingWhoState = storedFamily({
  key: 'erxes:onboarding:who',
  schema: z.object({ keys: z.array(z.string().max(120)).max(1), other: z.string().max(120) }),
  initial: NOTHING_PICKED,
});

export const onboardingStartState = storedFamily({
  key: 'erxes:onboarding:start',
  schema: z.string().max(100).nullable(),
  initial: null,
});

export const useOnboardingScope = () => {
  const { user, organization } = useSession();

  return `${organization.id}:${user.id}`;
};

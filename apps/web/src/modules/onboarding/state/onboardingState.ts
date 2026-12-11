import { storedFamily } from 'erxes-ui';
import { atom } from 'jotai';
import { z } from 'zod';
import { paths } from '~/lib/paths';
import { useSession } from '~/modules/auth/session';
import { NOTHING_PICKED } from '../setup/basicsChoices';

const ONBOARDING_STEPS = ['language', 'profile', 'who', 'goal', 'last'] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const onboardingStepState = storedFamily({
  key: 'erxes:onboarding:step',
  schema: z.enum(ONBOARDING_STEPS),
  initial: 'language',
});

export const onboardingWhoState = storedFamily({
  key: 'erxes:onboarding:who',
  schema: z.object({ keys: z.array(z.string().max(120)).max(1), other: z.string().max(120) }),
  initial: NOTHING_PICKED,
});

export const onboardingGoalState = storedFamily({
  key: 'erxes:onboarding:goal',
  schema: z.string().max(120).nullable(),
  initial: null,
});

export const onboardingLandingState = atom<string>(paths.home);

export const useOnboardingScope = () => {
  const { user, organization } = useSession();

  return `${organization.id}:${user.id}`;
};

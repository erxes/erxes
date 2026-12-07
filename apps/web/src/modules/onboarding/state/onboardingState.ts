import { storedFamily } from 'erxes-ui';
import { z } from 'zod';
import { useSession } from '~/modules/auth/session';

export const onboardingStepState = storedFamily({
  key: 'erxes:onboarding:step',
  schema: z.union([z.literal(1), z.literal(2)]),
  initial: 1,
});

export const onboardingThreadState = storedFamily({
  key: 'erxes:onboarding:thread',
  schema: z.string().nullable(),
  initial: null,
});

export const exampleDataChoiceState = storedFamily({
  key: 'erxes:onboarding:example-data',
  schema: z.boolean().nullable(),
  initial: null,
});

export const useOnboardingScope = () => {
  const { user, organization } = useSession();

  return `${organization.id}:${user.id}`;
};

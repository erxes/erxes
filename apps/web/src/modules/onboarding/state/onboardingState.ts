import { stored } from 'erxes-ui';
import { z } from 'zod';

export const onboardingStepState = stored({
  key: 'erxes:onboarding:step',
  schema: z.union([z.literal(1), z.literal(2)]),
  initial: 1,
});

export const onboardingThreadState = stored({
  key: 'erxes:onboarding:thread',
  schema: z.string().nullable(),
  initial: null,
});

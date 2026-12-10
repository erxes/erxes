import type { TOnboardingCard } from 'erxes-ui';
import { type ComponentType, isValidElement } from 'react';
import { z } from 'zod';
import { validEntries } from './validEntries';

const MOST = { roles: 2, businessKinds: 1, goals: 2 };

const drawable = (value: unknown) =>
  typeof value === 'function' ||
  (typeof value === 'object' && value !== null && '$$typeof' in value && !isValidElement(value));

const Card = z.object({
  key: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1),
  hint: z.string().optional(),
  icon: z.custom<ComponentType<{ className?: string }>>(drawable).optional(),
}) satisfies z.ZodType<TOnboardingCard>;

const Onboarding = z
  .object({ roles: z.unknown(), businessKinds: z.unknown(), goals: z.unknown() })
  .partial();

export const parseOnboarding = (remote: string, value: unknown) => {
  const parsed = Onboarding.optional().safeParse(value);

  if (!parsed.success) console.error(`[plugins] ${remote}: onboarding is not an object`);

  const cards = (slot: keyof typeof MOST) =>
    validEntries(remote, `onboarding.${slot}`, parsed.data?.[slot], Card).slice(0, MOST[slot]);

  return {
    roles: cards('roles'),
    businessKinds: cards('businessKinds'),
    goals: cards('goals'),
  };
};

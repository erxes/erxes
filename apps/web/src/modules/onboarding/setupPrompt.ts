import type { TFunction } from 'i18next';

export const FOCUS_AREAS = ['sales', 'support', 'commerce', 'agency'] as const;

export type FocusArea = (typeof FOCUS_AREAS)[number];

type T = TFunction<'core-onboarding'>;

export const focusAbout = (t: T, organization: string, focus: FocusArea) =>
  t('focus-about', {
    organization,
    focus: t(`focus-${focus}`),
    hint: t(`focus-${focus}-hint`),
    interpolation: { escapeValue: false },
  });

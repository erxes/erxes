import type { TFunction } from 'i18next';

export const FOCUS_AREAS = ['sales', 'support', 'commerce', 'agency'] as const;

export type FocusArea = (typeof FOCUS_AREAS)[number];

type T = TFunction<'core-onboarding'>;

export const focusAbout = (t: T, focus: FocusArea) =>
  t('focus-about', { focus: t(`focus-${focus}`), hint: t(`focus-${focus}-hint`) });

export const setupPrompt = (t: T, organization: string, about: string) =>
  t('setup-prompt', { organization, about: about.trim(), interpolation: { escapeValue: false } });

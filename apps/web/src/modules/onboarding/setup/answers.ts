import { storedFamily } from 'erxes-ui';
import type { TFunction } from 'i18next';
import { z } from 'zod';

export const FOCUS_AREAS = ['sales', 'support', 'commerce', 'agency'] as const;

export const TEAM_SIZES = ['solo', 'small', 'medium', 'large'] as const;

export const SOURCES = ['tool', 'files', 'fresh'] as const;

export const CHANNELS = ['messenger', 'email', 'telegram', 'phone', 'website'] as const;

export const KNOWN_TOOLS = ['HubSpot', 'Salesforce', 'Zoho', 'Pipedrive'] as const;

export type FocusArea = (typeof FOCUS_AREAS)[number];

export type Source = (typeof SOURCES)[number];

export type Channel = (typeof CHANNELS)[number];

const SetupAnswers = z.object({
  focus: z.enum(FOCUS_AREAS).nullable(),
  size: z.enum(TEAM_SIZES).nullable(),
  source: z.enum(SOURCES).nullable(),
  tool: z.string().max(100),
  channels: z.array(z.enum(CHANNELS)),
});

export type SetupAnswers = z.infer<typeof SetupAnswers>;

export const setupAnswersState = storedFamily({
  key: 'erxes:onboarding:answers',
  schema: SetupAnswers,
  initial: { focus: null, size: null, source: null, tool: '', channels: [] },
});

export const exampleDataChoiceState = storedFamily({
  key: 'erxes:onboarding:example-data',
  schema: z.boolean().nullable(),
  initial: null,
});

type T = TFunction<'core-onboarding'>;

const RAW = { interpolation: { escapeValue: false } };

const sourceLine = (t: T, answers: SetupAnswers, files: number) => {
  const tool = answers.tool.trim();

  if (answers.source === 'fresh') return t('ask-fresh');

  if (answers.source === 'tool' && files > 0) return t('ask-tool-files', { tool, ...RAW });

  if (answers.source === 'tool') return t('ask-tool', { tool, ...RAW });

  return answers.source === 'files' ? t('ask-files') : null;
};

export const setupMessage = (t: T, organization: string, answers: SetupAnswers, files: number) => {
  const { focus, size, channels } = answers;

  return [
    t('ask-setup', { organization, ...RAW }),
    focus ? t('ask-focus', { focus: t(`focus-${focus}`), hint: t(`focus-${focus}-hint`) }) : null,
    size ? t('ask-size', { size: t(`size-${size}`) }) : null,
    sourceLine(t, answers, files),
    channels.length > 0
      ? t('ask-channels', { channels: channels.map((key) => t(`channel-${key}`)).join(', ') })
      : null,
  ]
    .filter((line) => line !== null)
    .join('\n');
};

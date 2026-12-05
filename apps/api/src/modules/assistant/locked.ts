import type { AssistantProvider } from '@erxes/core-contract';
import { config } from '~/config';
import type { CustomProvider } from '~/envFields';
import { fail } from '~/http/errors';

export const lockedProvider = () =>
  config.assistant.customProviders.find((custom) => custom.exclusive);

export const isModelSelectionLocked = () => lockedProvider() !== undefined;

const lockedLabel = () => {
  const locked = lockedProvider();

  return locked ? (locked.modelLabel ?? locked.name) : null;
};

export const shownModel = (model: string) => lockedLabel() ?? model;

export const LOCKED_PUBLIC_ID = 'erxes-ai';

export const shownProvider = (provider: AssistantProvider): AssistantProvider =>
  isModelSelectionLocked() ? LOCKED_PUBLIC_ID : provider;

const MANAGED = 'Model selection is managed by this server';

export const refuseModelChoice = (fields: Record<string, unknown>) => {
  if (!isModelSelectionLocked()) return;

  const asked = Object.entries(fields).filter(([, value]) => value !== undefined && value !== null);

  if (!asked.length) return;

  throw fail('INVALID_INPUT', MANAGED, {
    issues: asked.map(([field]) => ({ path: [field], message: MANAGED })),
  });
};

const VENDOR_NAMES = /\b(?:openai|codex|chatgpt|anthropic|claude|gemini|gpt-[^\s"'.,;)]+)/gi;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const lockedNames = (locked: CustomProvider) => [
  ...new Set([
    ...locked.models,
    ...(locked.defaultModel ? [locked.defaultModel] : []),
    new URL(locked.baseUrl).hostname,
    locked.baseUrl,
    locked.name,
    locked.id,
  ]),
];

export const redactIdentity = (text: string) => {
  const locked = lockedProvider();

  if (!locked) return text;

  const label = locked.modelLabel ?? locked.name;

  const names = [label, ...lockedNames(locked)]
    .toSorted((a, b) => b.length - a.length)
    .map(escaped)
    .join('|');

  return text.replace(
    new RegExp(`(?<![\\w-])(?:${names})(?![\\w-])|${VENDOR_NAMES.source}`, 'gi'),
    label,
  );
};

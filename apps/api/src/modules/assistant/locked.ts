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
  ]),
];

export const redactIdentity = (text: string) => {
  const locked = lockedProvider();

  if (!locked) return text;

  const label = locked.modelLabel ?? locked.name;

  return lockedNames(locked)
    .toSorted((a, b) => b.length - a.length)
    .filter((name) => name !== label)
    .reduce(
      (redacted, name) =>
        redacted.replace(new RegExp(`(?<![\\w-])${escaped(name)}(?![\\w-])`, 'gi'), label),
      text,
    )
    .replace(VENDOR_NAMES, label);
};

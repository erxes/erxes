import { getSupportedThinkingLevels } from '@earendil-works/pi-ai/models';
import { type AssistantThinkingLevel, type AssistantProvider } from '@erxes/core-contract';
import {
  ASSISTANT_THINKING_LEVELS,
  type ASSISTANT_THINKING_KINDS,
} from '@erxes/core-db/assistantEnums';
import { findModelsDevModel } from './modelsDev';
import { customFamilyOf, customProviderOf, knownModelOf } from './providers';

type ThinkingKind = (typeof ASSISTANT_THINKING_KINDS)[number];

interface Thinking {
  kind: ThinkingKind;
  levels: AssistantThinkingLevel[];
}

export const NO_THINKING: Thinking = { kind: 'none', levels: [] };

const describedModel = (provider: AssistantProvider, model: string) => {
  const custom = customProviderOf(provider);

  return (
    findModelsDevModel(provider, model) ??
    (custom ? findModelsDevModel(customFamilyOf(custom), model) : undefined)
  );
};

export const modelDisplayName = (provider: AssistantProvider, model: string) => {
  const custom = customProviderOf(provider);

  if (custom?.exclusive && custom.modelLabel) return custom.modelLabel;

  const name = describedModel(provider, model)?.name?.trim();

  return name && name.toLowerCase() !== model.trim().toLowerCase() ? name : null;
};

const effortThinking = (values: string[]): Thinking | null => {
  const named = new Set(values.map((value) => (value === 'none' ? 'off' : value)));
  const levels = ASSISTANT_THINKING_LEVELS.filter((level) => named.has(level));

  return levels.length > 0 ? { kind: 'effort', levels } : null;
};

const knownThinking = (provider: AssistantProvider, model: string): Thinking => {
  const known = knownModelOf(provider, model);

  if (!known?.reasoning) return NO_THINKING;

  const supported = new Set(getSupportedThinkingLevels(known));
  const levels = ASSISTANT_THINKING_LEVELS.filter((level) => supported.has(level));

  return levels.length > 1 ? { kind: 'effort', levels } : { kind: 'fixed', levels: [] };
};

/** How a model thinks and the levels the member can pick, from models.dev or pi-ai's catalog. */
export const modelThinking = (provider: AssistantProvider, model: string): Thinking => {
  if (customProviderOf(provider)?.api === 'openai-completions') return NO_THINKING;

  const entry = describedModel(provider, model);

  if (!entry) return knownThinking(provider, model);

  if (!entry.reasoning) return NO_THINKING;

  const options = entry.reasoning_options ?? [];
  const effort = options.find((option) => option.type === 'effort' && option.values);
  const fromEffort = effort?.values ? effortThinking(effort.values) : null;

  if (fromEffort) return fromEffort;

  const budget = options.find((option) => option.type === 'budget_tokens');

  if (budget) {
    return {
      kind: 'budget',
      levels: (budget.min ?? 0) <= 0 ? ['off', 'low', 'medium', 'high'] : ['low', 'medium', 'high'],
    };
  }

  if (options.some((option) => option.type === 'toggle')) {
    return { kind: 'toggle', levels: ['off', 'high'] };
  }

  return { kind: 'fixed', levels: [] };
};

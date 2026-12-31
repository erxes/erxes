import type { AssistantProvider } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { usePlan } from '~/modules/saas/usePlan';

const PROVIDER_LABELS: Partial<Record<AssistantProvider, string>> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  openrouter: 'OpenRouter',
  trustedrouter: 'TrustedRouter',
  kimi: 'Kimi Moonshot API',
  'kimi-code': 'Kimi For Coding',
  grok: 'Grok',
  erxes: 'erxes AI',
};

/** SaaS runs on erxes AI only, which the platform manages: no own-key AI provider to connect. */
export const useErxesAiOnly = () => usePlan().data?.saas === true;

/** erxes AI is offered everywhere; own-key providers only on self-hosted. */
export const offeredHere = (provider: string, erxesAiOnly: boolean) =>
  !Object.hasOwn(PROVIDER_LABELS, provider) || provider === 'erxes' || !erxesAiOnly;

export type Listed = readonly { provider: AssistantProvider; label: string }[];

const builtinLabel = (provider: AssistantProvider) =>
  Object.hasOwn(PROVIDER_LABELS, provider) ? PROVIDER_LABELS[provider] : undefined;

export const providerName = (provider: AssistantProvider, listed: Listed = []) =>
  listed.find((entry) => entry.provider === provider)?.label ?? builtinLabel(provider) ?? provider;

type ModelGroups = readonly {
  provider: AssistantProvider;
  label: string;
  models: readonly { id: string; name: string | null }[];
}[];

/** Labels a model with its group, omitting the prefix when both carry the same name. */
export const formatModelLabel = (source: string | null | undefined, model: string) =>
  source && source.toLowerCase() !== model.toLowerCase() ? `${source} · ${model}` : model;

export const catalogModelLabel = (
  entries: ModelGroups,
  listed: Listed,
  choice: { provider: AssistantProvider; model: string },
) => {
  const group = entries.find(
    (entry) =>
      entry.provider === choice.provider && entry.models.some(({ id }) => id === choice.model),
  );

  const from = group?.label ?? providerName(choice.provider, listed);
  const name = group?.models.find(({ id }) => id === choice.model)?.name ?? choice.model;

  return formatModelLabel(from, name);
};

export const useAssistantProviders = () => useQuery(orpc.assistant.providers.queryOptions());

export const hasAiProvider = (listed: { data: Listed } | undefined) =>
  (listed?.data.length ?? 0) > 0;

export const useManagedAi = () => {
  const plan = usePlan().data;

  return plan?.saas === true || plan?.aiLocked === true;
};

export const useProviderName = () => {
  const listed = useAssistantProviders().data?.data;

  return (provider: AssistantProvider) => providerName(provider, listed);
};

export const useOffered = () => {
  const erxesAiOnly = useErxesAiOnly();

  return (provider: string) => offeredHere(provider, erxesAiOnly);
};

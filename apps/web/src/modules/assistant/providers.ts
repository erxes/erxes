import type { AssistantProvider } from '@erxes/core-contract';
import { usePlan } from '~/modules/saas/usePlan';

export const PROVIDER_LABELS: Record<AssistantProvider, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  openrouter: 'OpenRouter',
  kimi: 'Kimi Moonshot API',
  'kimi-code': 'Kimi For Coding',
  grok: 'Grok',
  erxes: 'erxes AI',
};

/** SaaS runs on erxes AI only: no AI provider of its own to connect or manage. */
export const useErxesAiOnly = () => usePlan().data?.saas === true;

export const offeredHere = (provider: string, erxesAiOnly: boolean) =>
  !Object.hasOwn(PROVIDER_LABELS, provider) || (provider === 'erxes') === erxesAiOnly;

export const useOffered = () => {
  const erxesAiOnly = useErxesAiOnly();

  return (provider: string) => offeredHere(provider, erxesAiOnly);
};

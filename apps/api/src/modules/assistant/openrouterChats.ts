import type { OpenAICompletionsCompat } from '@earendil-works/pi-ai';
import { hasApi } from '@earendil-works/pi-ai/models';
import { openrouterProvider } from '@earendil-works/pi-ai/providers/openrouter';
import { findModelsDevModel } from './modelsDev';

const TRUSTEDROUTER_COMPAT: OpenAICompletionsCompat = {
  supportsStore: false,
  supportsDeveloperRole: false,
  maxTokensField: 'max_tokens',
};

export const openrouterChats = () =>
  openrouterProvider()
    .getModels()
    .filter((model) => hasApi(model, 'openai-completions'));

/** pi-ai has no TrustedRouter catalog: its OpenRouter one, for the ids TrustedRouter serves too. */
export const trustedrouterChats = () =>
  openrouterChats()
    .filter((model) => findModelsDevModel('trustedrouter', model.id))
    .map((model) => ({
      ...model,
      compat: TRUSTEDROUTER_COMPAT,
      headers: { 'X-Title': 'erxes' },
    }));

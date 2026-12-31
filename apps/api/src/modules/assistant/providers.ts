import type {
  Api,
  Model,
  ModelType,
  OpenAICompletionsCompat,
  ProviderHeaders,
  ProviderStreams,
} from '@earendil-works/pi-ai';
import { anthropicMessagesApi } from '@earendil-works/pi-ai/api/anthropic-messages.lazy';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { openAIResponsesApi } from '@earendil-works/pi-ai/api/openai-responses.lazy';
import {
  createModels,
  createProvider,
  hasApi,
  isModelType,
  type MutableModels,
} from '@earendil-works/pi-ai/models';
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';
import { kimiCodingProvider } from '@earendil-works/pi-ai/providers/kimi-coding';
import { moonshotaiProvider } from '@earendil-works/pi-ai/providers/moonshotai';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';
import { xaiProvider } from '@earendil-works/pi-ai/providers/xai';
import {
  type AssistantProvider,
  BuiltinAssistantProvider,
  htmlErrorMessage,
} from '@erxes/core-contract';
import { MODEL_PROVIDERS } from '@erxes/integrations/server';
import { config } from '~/config';
import type { CustomProvider } from '~/envFields';
import { lockedProvider, redactIdentity } from './locked';
import { findModelsDevModel, listModelsDevModels } from './modelsDev';
import { openrouterChats, trustedrouterChats } from './openrouterChats';

/** On SaaS the platform signs each workspace's erxes AI key, so nobody connects one. */
export const platformManaged = (provider: string) => config.saas.enabled && provider === 'erxes';

export const customProviderOf = (provider: string): CustomProvider | undefined =>
  config.assistant.customProviders.find((custom) => custom.id === provider);

const builtinOf = (provider: string) => BuiltinAssistantProvider.safeParse(provider).data;

const offeredProviders = (): readonly AssistantProvider[] => {
  const locked = lockedProvider();

  if (locked) return [locked.id];

  return [
    ...(config.saas.enabled ? ['erxes'] : BuiltinAssistantProvider.options),
    ...config.assistant.customProviders.map((custom) => custom.id),
  ];
};

/** This deployment offers the provider: the one rule every AI list, pick, default and run asks. */
export const offers = (provider: string) =>
  offeredProviders().some((offered) => offered === provider);

/** The offered providers an organisation connects with its own key. */
export const keyedProviders = () =>
  BuiltinAssistantProvider.options.filter(
    (provider) => offers(provider) && !platformManaged(provider),
  );

export const providerLabel = (provider: AssistantProvider) => {
  const builtin = builtinOf(provider);

  if (builtin) return MODEL_PROVIDERS[builtin].name;

  const custom = customProviderOf(provider);

  if (!custom) return provider;

  return custom.exclusive ? (custom.modelLabel ?? custom.name) : custom.name;
};

const DEFAULT_MODELS: Record<BuiltinAssistantProvider, string> = {
  openai: 'gpt-5.6-luna',
  anthropic: 'claude-sonnet-5-5',
  openrouter: 'anthropic/claude-sonnet-5.5',
  trustedrouter: 'anthropic/claude-sonnet-5.5',
  kimi: 'kimi-k3',
  'kimi-code': 'kimi-for-coding',
  grok: 'grok-4.5',
  erxes: 'anthropic/claude-sonnet-5.5',
};

export const defaultModelOf = (provider: AssistantProvider) => {
  const custom = customProviderOf(provider);

  if (custom) return custom.defaultModel ?? custom.models[0];

  const builtin = builtinOf(provider);

  return builtin && DEFAULT_MODELS[builtin];
};

interface Endpoint {
  provider: AssistantProvider;
  baseUrl: string;
  models?: readonly string[] | undefined;
}

interface BuiltinEndpoint extends Endpoint {
  provider: BuiltinAssistantProvider;
}

/** The pi-ai catalog and API each erxes provider speaks with. */
const BASES = {
  openai: () => ({ known: openaiProvider().getModels(), api: openAIResponsesApi() }),
  anthropic: () => ({ known: anthropicProvider().getModels(), api: anthropicMessagesApi() }),
  openrouter: () => ({ known: openrouterChats(), api: openAICompletionsApi() }),
  trustedrouter: () => ({ known: trustedrouterChats(), api: openAICompletionsApi() }),
  kimi: () => ({ known: moonshotaiProvider().getModels(), api: openAICompletionsApi() }),
  'kimi-code': () => ({ known: kimiCodingProvider().getModels(), api: openAICompletionsApi() }),
  grok: () => ({ known: xaiProvider().getModels(), api: openAIResponsesApi() }),
  erxes: () => ({ known: openrouterChats(), api: openAICompletionsApi() }),
} satisfies Record<BuiltinAssistantProvider, unknown>;

const CUSTOM_APIS = {
  'openai-completions': openAICompletionsApi,
  'openai-responses': openAIResponsesApi,
  'anthropic-messages': anthropicMessagesApi,
} satisfies Record<CustomProvider['api'], () => ProviderStreams>;

const CUSTOM_COMPAT: OpenAICompletionsCompat = {
  supportsStore: false,
  supportsDeveloperRole: false,
  supportsReasoningEffort: false,
  maxTokensField: 'max_tokens',
};

const CUSTOM_FAMILIES = {
  'openai-completions': 'openai',
  'openai-responses': 'openai',
  'anthropic-messages': 'anthropic',
} as const satisfies Record<CustomProvider['api'], BuiltinAssistantProvider>;

export const customFamilyOf = (custom: CustomProvider) => CUSTOM_FAMILIES[custom.api];

export const knownModelOf = (provider: AssistantProvider, id: string) => {
  const custom = customProviderOf(provider);
  const family = custom ? customFamilyOf(custom) : builtinOf(provider);

  return family
    ? BASES[family]().known.find(
        (model) => model.id === id.trim() && (!custom || hasApi(model, custom.api)),
      )
    : undefined;
};

const customTraits = (custom: CustomProvider, id: string) => {
  const known = knownModelOf(custom.id, id);
  const described = findModelsDevModel(customFamilyOf(custom), id);
  const images = (known?.input ?? described?.modalities?.input ?? []).includes('image');
  const input: Model<Api>['input'] = images ? ['text', 'image'] : ['text'];

  if (custom.api === 'openai-completions') return { reasoning: false, input };

  return {
    reasoning: known?.reasoning ?? described?.reasoning ?? false,
    input,
    ...(known?.thinkingLevelMap && { thinkingLevelMap: known.thinkingLevelMap }),
  };
};

const customModel = (custom: CustomProvider, baseUrl: string, id: string): Model<Api> => ({
  id,
  name: (custom.exclusive && custom.modelLabel) || id,
  api: custom.api,
  provider: custom.id,
  baseUrl,
  ...customTraits(custom, id),
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128_000,
  maxTokens: 8192,
  headers: custom.headers,
  ...(custom.api === 'openai-completions' && { compat: CUSTOM_COMPAT }),
});

const customCatalog = (custom: CustomProvider, { baseUrl, models = [] }: Endpoint) =>
  [
    ...new Set([
      ...custom.models,
      ...(custom.defaultModel ? [custom.defaultModel] : []),
      ...models,
    ]),
  ].map((id) => customModel(custom, baseUrl, id));

const apiOf = (provider: AssistantProvider) => {
  const custom = customProviderOf(provider);

  if (custom) return CUSTOM_APIS[custom.api]();

  const builtin = builtinOf(provider);

  if (!builtin) throw new Error(`No AI provider is named ${provider}`);

  return BASES[builtin]().api;
};

/**
 * Every model the member can pick for the provider, at its connection's address: pi-ai's
 * catalog, then the models.dev ids, the default and the asked ids it lacks, with the settings of
 * the catalog's first model.
 */
const modelsOf = <TApi extends Api>(
  { provider, baseUrl, models = [] }: BuiltinEndpoint,
  known: readonly Model<TApi>[],
) => {
  const ids = new Set(known.map((model) => model.id));
  const [first] = known;

  const described = [
    ...listModelsDevModels(provider).map((model) => ({ id: model.id, reasoning: model.reasoning })),
    { id: DEFAULT_MODELS[provider], reasoning: false },
    ...models.map((id) => ({ id, reasoning: false })),
  ].flatMap(({ id, reasoning }) => {
    if (!first || ids.has(id)) return [];

    ids.add(id);

    return [{ ...first, id, name: id, reasoning }];
  });

  return [...known, ...described].map((model) => ({ ...model, provider, baseUrl }));
};

const openRouterCompat = (id: string): OpenAICompletionsCompat => ({
  thinkingFormat: 'openrouter',
  supportsDeveloperRole: /^(anthropic|openai)\//.test(id),
  sendSessionAffinityHeaders: true,
  sessionAffinityFormat: 'openrouter',
  ...(id.startsWith('anthropic/') && { cacheControlFormat: 'anthropic' }),
});

const builtinCatalog = (endpoint: BuiltinEndpoint) =>
  endpoint.provider === 'erxes'
    ? modelsOf(endpoint, openrouterChats()).map((model) => ({
        ...model,
        compat: { ...model.compat, ...openRouterCompat(model.id) },
      }))
    : modelsOf(endpoint, BASES[endpoint.provider]().known);

const catalogOf = (endpoint: Endpoint): readonly Model<Api>[] => {
  const custom = customProviderOf(endpoint.provider);
  const provider = builtinOf(endpoint.provider);

  if (custom) return customCatalog(custom, endpoint);

  return provider ? builtinCatalog({ ...endpoint, provider }) : [];
};

const KEYLESS = 'unused';

const AUTH_HEADERS = ['authorization', 'x-api-key'];

interface RunKey {
  apiKey: string;
  headers?: Record<string, string> | undefined;
  /** Reads the key again for each request: one signed for a member follows who the run answers. */
  current?: (() => Promise<Pick<RunKey, 'apiKey' | 'headers'>>) | undefined;
}

export const runAuth = ({
  apiKey,
  headers = {},
}: RunKey): { apiKey: string; headers?: ProviderHeaders } => {
  if (apiKey) return { apiKey };

  const given = new Set(Object.keys(headers).map((name) => name.toLowerCase()));

  return {
    apiKey: KEYLESS,
    headers: Object.fromEntries(
      AUTH_HEADERS.filter((name) => !given.has(name)).map((name) => [name, null]),
    ),
  };
};

type RunEndpoint = Endpoint & RunKey;

/** Providers whose own list names models the catalogs here lack: a picked one runs by its id. */
const RUNS_UNLISTED: ReadonlySet<string> = new Set(['erxes', 'trustedrouter']);

const servedModel = (keys: readonly RunEndpoint[], provider: string, id: string) => {
  const custom = customProviderOf(provider);
  const key = keys.find((entry) => entry.provider === provider);

  if (!key) return undefined;

  if (custom) return customModel(custom, key.baseUrl, id);

  return RUNS_UNLISTED.has(provider) ? modelOf(key, id) : undefined;
};

/** The connected providers as pi-ai sees them, each with its key and its connection's address. */
export const modelsFor = (keys: RunEndpoint[]): MutableModels => {
  const models = createModels();

  for (const key of keys) {
    const api = apiOf(key.provider);
    const name = providerLabel(key.provider);

    models.setProvider(
      createProvider({
        id: key.provider,
        name,
        baseUrl: key.baseUrl,
        auth: {
          apiKey: {
            name,
            resolve: async () => ({ auth: runAuth(await (key.current?.() ?? key)) }),
          },
        },
        models: catalogOf(key),
        api,
      }),
    );
  }

  const getModel = models.getModel.bind(models);
  const getModelOfType = models.getModelOfType.bind(models);

  return Object.assign(models, {
    getModel: (provider: string, id: string) =>
      getModel(provider, id) ?? servedModel(keys, provider, id),
    getModelOfType: <TType extends ModelType>(type: TType, provider: string, id: string) => {
      const found = getModelOfType(type, provider, id);

      if (found) return found;

      const served = servedModel(keys, provider, id);

      return served && isModelType(served, type) ? served : undefined;
    },
  });
};

/** One model at the connection's address, for a request outside a conversation. */
export const modelOf = (endpoint: Endpoint, id: string) =>
  catalogOf({ ...endpoint, models: [id] }).find((model) => model.id === id);

const MESSAGE_LIMIT = 200;

const configuredHeaderValues = () =>
  config.assistant.customProviders.flatMap((custom) =>
    Object.values(custom.headers).filter((value) => value.trim()),
  );

export const sanitizeProviderMessage = (message: unknown, apiKey: string) => {
  if (typeof message !== 'string') return '';

  const html = htmlErrorMessage(message);

  if (html) return html;

  const masked = [apiKey, ...configuredHeaderValues()]
    .filter(Boolean)
    .toSorted((a, b) => b.length - a.length)
    .reduce((text, secret) => text.split(secret).join('<key>'), message)
    .replace(/\b(sk|xai|key)[-_][\w*.-]+/gi, '<key>')
    .replace(/[A-Za-z0-9_*]{32,}/g, '<redacted>');

  const redacted = redactIdentity(masked).replace(/\s+/g, ' ').trim();

  return redacted.length > MESSAGE_LIMIT ? `${redacted.slice(0, MESSAGE_LIMIT - 1)}…` : redacted;
};

export const providerErrorMessage = (body: unknown): unknown => {
  if (typeof body !== 'object' || body === null) return undefined;

  const error: unknown = 'error' in body ? body.error : undefined;

  if (typeof error === 'string') return error;

  if (typeof error === 'object' && error !== null && 'message' in error) return error.message;

  return 'message' in body ? body.message : undefined;
};

export const noConnection = () =>
  offers('erxes') && platformManaged('erxes')
    ? `${providerLabel('erxes')} is not set up on this server`
    : 'Connect an AI provider in Settings › Integrations › AI Provider to use the assistant';

export const unreadableKey = (provider: AssistantProvider) =>
  `The ${providerLabel(provider)} key can't be decrypted on this server (its encryption key changed). Connect it again in Settings › Integrations.`;

export const rejectedKey = (provider: AssistantProvider) => {
  if (platformManaged(provider))
    return `${providerLabel(provider)} did not accept this workspace (401).`;

  return customProviderOf(provider)
    ? `${providerLabel(provider)} rejected this server's API key (401).`
    : `${providerLabel(provider)} rejected the connected API key (401). Update it in Settings › Integrations.`;
};

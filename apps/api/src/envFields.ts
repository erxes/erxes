import {
  ASSISTANT_CUSTOM_PROVIDER_LIMIT,
  ASSISTANT_PROVIDER_ID,
  AssistantModelId,
  BuiltinAssistantProvider,
} from '@erxes/core-contract';
import { BOOLEAN_STRINGS } from '@erxes/core-db/enums';
import { z } from 'zod';

/** The kinds of value `env.ts` reads. Blank counts as unset; values are trimmed. */
export const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() || undefined : value),
    schema.optional(),
  );

export const text = optional(z.string());

export const flag = optional(z.enum(BOOLEAN_STRINGS).transform((value) => value === 'true'));

export const positive = (fallback: number) =>
  optional(z.coerce.number().positive()).transform((value) => value ?? fallback);

export const baseUrl = (fallback: string) =>
  optional(z.url())
    .transform((value) => value ?? fallback)
    .transform((value) => value.replace(/\/+$/, ''));

export const overrideUrl = optional(z.url()).transform((value) => value?.replace(/\/+$/, ''));

export const list = optional(z.string()).transform((value) =>
  (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean),
);

const OAuthApp = z.object({ clientId: z.string().min(1), clientSecret: z.string().min(1) });

/** OAuth apps by key, as JSON: `{"<key>":{"clientId":"…","clientSecret":"…"}}`. */
export const oauthApps = optional(z.string())
  .transform((value, ctx) => {
    if (!value) return {};

    try {
      return z.record(z.string(), OAuthApp).parse(JSON.parse(value));
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'JSON: {"<key>":{"clientId":"…","clientSecret":"…"}}',
      });

      return z.NEVER;
    }
  })
  .pipe(z.record(z.string(), OAuthApp));

const CUSTOM_PROVIDER_APIS = [
  'openai-completions',
  'openai-responses',
  'anthropic-messages',
] as const;

const ModelId = z.string().trim().pipe(AssistantModelId);

const CustomProvider = z.strictObject({
  id: z
    .string()
    .regex(ASSISTANT_PROVIDER_ID, 'id: lowercase letters, digits and dashes, up to 32')
    .refine((id) => !BuiltinAssistantProvider.safeParse(id).success, 'id: a built-in provider'),
  name: z.string().trim().min(1),
  baseUrl: z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, '')),
  apiKey: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  api: z.enum(CUSTOM_PROVIDER_APIS).default('openai-completions'),
  defaultModel: ModelId.optional(),
  models: z.array(ModelId).default([]),
  headers: z.record(z.string(), z.string()).default({}),
  modelLabel: z.string().trim().min(1).optional(),
  discoverModels: z.boolean().default(true),
  exclusive: z.boolean().default(false),
});

export type CustomProvider = z.infer<typeof CustomProvider>;

const CustomProviders = z
  .array(CustomProvider)
  .max(ASSISTANT_CUSTOM_PROVIDER_LIMIT)
  .superRefine((providers, ctx) => {
    const ids = providers.map((provider) => provider.id);

    for (const [index, id] of ids.entries()) {
      if (ids.indexOf(id) !== index) {
        ctx.addIssue({ code: 'custom', path: [index, 'id'], message: `id: ${id} is used twice` });
      }
    }

    for (const [index, provider] of providers.entries()) {
      if (!provider.exclusive && provider.modelLabel !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'modelLabel'],
          message: 'modelLabel: only used with exclusive: true',
        });
      }
    }

    const exclusive = providers.flatMap((provider, index) => (provider.exclusive ? [index] : []));

    for (const index of exclusive.slice(1)) {
      ctx.addIssue({
        code: 'custom',
        path: [index, 'exclusive'],
        message: 'exclusive: only one provider may be exclusive',
      });
    }

    for (const index of exclusive) {
      const provider = providers[index];

      if (provider && !provider.defaultModel && !provider.models.length) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'defaultModel'],
          message: 'exclusive: set defaultModel or models',
        });
      }
    }
  });

export const customProviders = optional(z.string())
  .transform((value, ctx) => {
    if (!value) return [];

    try {
      const parsed: unknown = JSON.parse(value);

      return parsed;
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'JSON: [{"id":"…","name":"…","baseUrl":"https://…/v1"}]',
      });

      return z.NEVER;
    }
  })
  .pipe(CustomProviders);

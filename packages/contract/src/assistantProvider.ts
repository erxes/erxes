import { ASSISTANT_PROVIDERS } from '@erxes/core-db/assistantEnums';
import { z } from 'zod';

export const BuiltinAssistantProvider = z.enum(ASSISTANT_PROVIDERS);

export type BuiltinAssistantProvider = z.infer<typeof BuiltinAssistantProvider>;

export const ASSISTANT_PROVIDER_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;

export const ASSISTANT_CUSTOM_PROVIDER_LIMIT = 20;

export const AssistantProvider = z
  .string()
  .regex(ASSISTANT_PROVIDER_ID, 'lowercase letters, digits and dashes, up to 32');

export type AssistantProvider = z.infer<typeof AssistantProvider>;

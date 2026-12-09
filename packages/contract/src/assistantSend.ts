import { ASSISTANT_THREAD_PURPOSES } from '@erxes/core-db/assistantEnums';
import { z } from 'zod';
import { AssistantProvider } from './assistantProvider';
import { Id } from './common';
import { AgentConversationKey, AssistantThinkingLevel, IntegrationKey, PluginName } from './values';

export const AssistantModelId = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,127}$/, 'a model id such as gpt-6-luna');

export const AssistantMessagePart = z.looseObject({ type: z.string() });

export type AssistantMessagePart = z.infer<typeof AssistantMessagePart>;

export const AssistantThreadPurpose = z.enum(ASSISTANT_THREAD_PURPOSES);

export type AssistantThreadPurpose = z.infer<typeof AssistantThreadPurpose>;

export const AssistantSendRequest = z
  .object({
    threadId: Id.optional(),
    message: z.object({ parts: z.array(AssistantMessagePart).min(1).max(200) }),
    provider: AssistantProvider.optional(),
    model: AssistantModelId.optional(),
    thinkingLevel: AssistantThinkingLevel.optional(),
    plugin: PluginName.optional(),
    agentKey: IntegrationKey.optional(),
    instance: AgentConversationKey.optional(),
    purpose: AssistantThreadPurpose.optional(),
  })
  .refine(
    ({ threadId, ...agent }) =>
      [agent.plugin, agent.agentKey, agent.instance].filter(Boolean).length ===
      (threadId || !agent.plugin ? 0 : 3),
    { message: 'plugin, agentKey and instance go together, without a threadId', path: ['plugin'] },
  )
  .refine(({ threadId, plugin, purpose }) => !purpose || (!threadId && !plugin), {
    message: 'purpose starts a conversation with the assistant, without a threadId or plugin',
    path: ['purpose'],
  });

export type AssistantSendRequest = z.infer<typeof AssistantSendRequest>;

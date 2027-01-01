import { AGENT_WHEN_BUSY } from '@erxes/core-db/assistantEnums';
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

export const AssistantSendRequest = z
  .object({
    threadId: Id.optional(),
    message: z.object({
      id: z
        .string()
        .regex(/^[\w-]{1,64}$/)
        .optional()
        .describe('Names the message: the conversation shows it with this id in a `data-id` part'),
      parts: z.array(AssistantMessagePart).min(1).max(200),
    }),
    provider: AssistantProvider.optional(),
    model: AssistantModelId.optional(),
    thinkingLevel: AssistantThinkingLevel.optional().describe(
      'Deprecated: ignored; the agent chooses thinking effort per task.',
    ),
    plugin: PluginName.optional(),
    agentKey: IntegrationKey.optional(),
    instance: AgentConversationKey.optional(),
    /** The AI employee (its team member id) a new conversation is with. */
    actsAs: Id.optional(),
    /** While a reply is being written: joins it after its current step, or waits for its end. */
    whenBusy: z.enum(AGENT_WHEN_BUSY).optional(),
  })
  .refine(
    ({ actsAs, threadId, plugin, agentKey, instance }) =>
      !actsAs || ![threadId, plugin, agentKey, instance].some(Boolean),
    {
      message: 'actsAs starts a conversation: send it without threadId, plugin, agentKey, instance',
      path: ['actsAs'],
    },
  )
  .refine(
    ({ threadId, ...agent }) =>
      [agent.plugin, agent.agentKey, agent.instance].filter(Boolean).length ===
      (threadId || !agent.plugin ? 0 : 3),
    { message: 'plugin, agentKey and instance go together, without a threadId', path: ['plugin'] },
  );

export type AssistantSendRequest = z.infer<typeof AssistantSendRequest>;

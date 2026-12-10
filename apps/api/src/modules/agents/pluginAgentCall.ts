import {
  PluginAgentKnowledge,
  PluginAgentKnowledgeRequest,
  type PluginAgentConversation,
} from '@erxes/core-contract';
import { newId } from '@erxes/core-db';
import { z } from 'zod';
import { logger } from '~/logger';
import { jsonOf, refusal } from '~/modules/apiTools/results';
import { deliverToPlugin } from '~/modules/plugins/pluginDelivery';

const TIMEOUT_MS = 10_000;

const KNOWLEDGE_MAX_BYTES = 128_000;

const log = logger.child({ component: 'agents' });

interface AgentCall {
  plugin: string;
  url: string;
  key: string;
  ask: 'setup' | 'knowledge';
  orgId: string;
  body: unknown;
  maxBytes: number;
}

export const callPluginAgent = async ({
  plugin,
  url,
  key,
  ask,
  orgId,
  body,
  maxBytes,
}: AgentCall) =>
  jsonOf(
    await deliverToPlugin({
      plugin,
      url,
      path: `/agents/${key}/${ask}`,
      orgId,
      kind: 'agent',
      id: newId(),
      body: JSON.stringify(body),
      typ: 'erxes-core-agent+jwt',
      headers: { 'User-Agent': 'erxes-agents/1' },
      timeoutMs: TIMEOUT_MS,
      maxBytes,
    }),
  );

export const pluginKnowledge =
  (plugin: string, url: string, orgId: string, conversation: PluginAgentConversation) =>
  async (query: string) => {
    try {
      const { data } = PluginAgentKnowledge.parse(
        await callPluginAgent({
          plugin,
          url,
          key: conversation.key,
          ask: 'knowledge',
          orgId,
          body: PluginAgentKnowledgeRequest.parse({ ...conversation, orgId, query }),
          maxBytes: KNOWLEDGE_MAX_BYTES,
        }),
      );

      return { passages: data };
    } catch (error) {
      log.warn(
        {
          plugin,
          why:
            error instanceof z.ZodError
              ? z.prettifyError(error)
              : error instanceof Error
                ? error.message
                : String(error),
        },
        "agents: a plugin agent's knowledge search failed",
      );

      return refusal('KNOWLEDGE_UNAVAILABLE', 'The knowledge could not be searched right now');
    }
  };

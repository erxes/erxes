import { type PluginAgentKnowledge, PluginAgentKnowledgeRequest } from '@erxes/core-contract';
import { z } from 'zod';
import { bodyDigest, verifyCoreToken, type VerifyOptions } from './coreToken';
import { bearerOf } from './verify';

const AgentClaims = z.object({ sha: z.string(), agent: z.string(), org: z.string() });

/** What a plugin answers an agent's search with (`PluginAgentKnowledge`, `url` left out for none). */
export type PluginAgentKnowledgeAnswer = z.input<typeof PluginAgentKnowledge>;

/**
 * Verifies the search of an agent whose setup said `knowledge: true`
 * (`POST <api.url>/agents/<key>/knowledge`) and returns it, as `verifyCoreAgentSetup` does: pass
 * the raw body text; it throws if anything is off. Answer 200 with a `PluginAgentKnowledgeAnswer`
 * within 10 seconds, the best passages first (at most 5, each text up to 4,000 characters), and
 * only what this `instance` may tell whoever it talks with.
 */
export const verifyCoreAgentKnowledge = async (
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
): Promise<PluginAgentKnowledgeRequest> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no core token');

  const claims = await verifyCoreToken(token, options, 'erxes-core-agent+jwt', AgentClaims);

  if (claims.sha !== (await bodyDigest(rawBody)))
    throw new Error('the body does not match the token');

  const request = PluginAgentKnowledgeRequest.parse(JSON.parse(rawBody));

  if (request.orgId !== claims.org) throw new Error('the search does not match the token');

  return request;
};

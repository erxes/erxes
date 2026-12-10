import {
  type PluginAgentKnowledge,
  PluginAgentKnowledgeRequest,
  type PluginAgentSetup,
  PluginAgentSetupRequest,
} from '@erxes/core-contract';
import { z } from 'zod';
import { bodyDigest, verifyCoreToken, type VerifyOptions } from './coreToken';
import { bearerOf } from './verify';

const AgentClaims = z.object({ sha: z.string(), agent: z.string(), org: z.string() });

const verifyAgentRequest = async <T extends { orgId: string }>(
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
  schema: z.ZodType<T>,
): Promise<T> => {
  const token = bearerOf(authorization);

  if (!token) throw new Error('no core token');

  const claims = await verifyCoreToken(token, options, 'erxes-core-agent+jwt', AgentClaims);

  if (claims.sha !== (await bodyDigest(rawBody)))
    throw new Error('the body does not match the token');

  const request = schema.parse(JSON.parse(rawBody));

  if (request.orgId !== claims.org) throw new Error('the request does not match the token');

  return request;
};

/** What a plugin answers core's agent setup request with (`PluginAgentSetup`, defaults left out). */
export type PluginAgentSetupAnswer = z.input<typeof PluginAgentSetup>;

/**
 * Verifies core's request for one conversation's setup of an agent the manifest's `agents`
 * declares (`POST <api.url>/agents/<key>/setup`) and returns it: the token is core's, for this
 * plugin, unexpired, and signs this exact body (pass the raw body text). Throws if anything is off.
 * Answer 200 with a `PluginAgentSetupAnswer` for `orgId`, `instance` and `conversation` within
 * 10 seconds, or 403 to refuse the conversation (a member who may not use `instance`: they get
 * `AGENT_REFUSED`); anything else fails the run. Core asks again whenever a server opens the
 * conversation.
 */
export const verifyCoreAgentSetup = (
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
): Promise<PluginAgentSetupRequest> =>
  verifyAgentRequest(authorization, rawBody, options, PluginAgentSetupRequest);

/** What a plugin answers an agent's search with (`PluginAgentKnowledge`, `url` left out for none). */
export type PluginAgentKnowledgeAnswer = z.input<typeof PluginAgentKnowledge>;

/**
 * Verifies the search of an agent whose setup said `knowledge: true`
 * (`POST <api.url>/agents/<key>/knowledge`) and returns it, as `verifyCoreAgentSetup` does: pass
 * the raw body text; it throws if anything is off. Answer 200 with a `PluginAgentKnowledgeAnswer`
 * within 10 seconds, the best passages first (at most 5, each text up to 4,000 characters), and
 * only what this `instance` may tell whoever it talks with.
 */
export const verifyCoreAgentKnowledge = (
  authorization: string | undefined | null,
  rawBody: string,
  options: VerifyOptions,
): Promise<PluginAgentKnowledgeRequest> =>
  verifyAgentRequest(authorization, rawBody, options, PluginAgentKnowledgeRequest);

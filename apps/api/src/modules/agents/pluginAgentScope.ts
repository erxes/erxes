import type { EntryRecord, InputSubmissionDraft } from '@earendil-works/pi-durable';
import { AgentConversationKey, Id, type PluginAgentConversation } from '@erxes/core-contract';
import { assistantThreads, type Db } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { fail, notFound } from '~/http/errors';
import { PLUGIN_ENTRY } from '~/modules/assistant/names';
import { activeInstallation } from '~/modules/plugins/pluginDelivery';
import type { AgentScope } from './agent';
import type { AgentToolCall } from './tool';

/**
 * A conversation's key in its agent's storage, `<org>:<instance>:<conversation>`. Storage keys
 * are unique across organisations, and plugins pick their ids, so the organisation leads; the
 * plugin's ids are `AgentConversationKey`s, which have no colon, so none reaches another key.
 */
export const pluginAgentScopeKey = (
  orgId: string,
  { instance, conversation }: Pick<PluginAgentConversation, 'instance' | 'conversation'>,
) => `${orgId}:${instance}:${conversation}`;

const ScopeKey = z.tuple([Id, AgentConversationKey, AgentConversationKey]);

/** The conversation a plugin agent's scope names (`pluginAgentScopeKey`), in its own organisation only. */
export const pluginAgentConversation = (key: string, scope: AgentScope) => {
  const [orgId, instance, conversation] = ScopeKey.parse(scope.key.split(':'));

  if (orgId !== scope.orgId) throw new Error(`${scope.key} is not ${scope.orgId}'s conversation`);

  return { key, instance, conversation };
};

const MEMBER_INPUT = 'agent.member';

const PLAIN_INPUT = 'pi.user';

const ForMember = z.object({ forUserId: Id });

interface PluginMessage {
  plugin: string;
  text: string;
  forUserId?: string | undefined;
  shown?: string | undefined;
  inMemberChat: boolean;
}

const inputEntry = ({
  plugin,
  text,
  forUserId,
  shown,
  inMemberChat,
}: PluginMessage): InputSubmissionDraft['entry'] => {
  if (inMemberChat) {
    return {
      kind: PLUGIN_ENTRY,
      data: { postedBy: { plugin }, parts: [{ type: 'text', text: shown ?? text }], sent: text },
    };
  }

  return forUserId ? { kind: MEMBER_INPUT, data: { forUserId } } : undefined;
};

export const pluginInput = (message: PluginMessage): InputSubmissionDraft => {
  const entry = inputEntry(message);

  return { type: 'input', content: message.text, ...(entry ? { entry } : {}) };
};

export const threadMember = async (
  tx: Db,
  plugin: string,
  { key, instance, conversation }: PluginAgentConversation,
) => {
  const [thread] = await tx
    .select({ userId: assistantThreads.userId })
    .from(assistantThreads)
    .where(
      and(
        eq(assistantThreads.id, conversation),
        eq(assistantThreads.plugin, plugin),
        eq(assistantThreads.agentKey, key),
        eq(assistantThreads.instance, instance),
      ),
    )
    .limit(1);

  return thread?.userId ?? null;
};

const UNKNOWN_MEMBER = "Who this run is for can't be read, so it calls nothing";

const memberOfInput = (entry: EntryRecord | undefined) => {
  if (entry?.kind === MEMBER_INPUT) return ForMember.parse(entry.data).forUserId;

  if (entry?.kind === PLAIN_INPUT) return null;

  throw new Error(UNKNOWN_MEMBER);
};

export const runMember = async (call: AgentToolCall) => {
  const inputs = await call.runInputs();

  if (!inputs.length) throw new Error(UNKNOWN_MEMBER);

  const members = new Set(inputs.map(memberOfInput));

  if (members.size > 1) throw new Error('One run answers messages for different members');

  const [member = null] = members;

  return member;
};

/**
 * The plugin's API address (null without one), while it is installed here with `agents:run`
 * granted and its manifest declares the agent; else 404 or 403 SCOPE_REQUIRED.
 */
export const declaredAgent = async (tx: Db, plugin: string, key: string) => {
  const installed = await activeInstallation(tx, plugin);

  if (!installed?.manifest?.agents?.some((agent) => agent.key === key)) throw notFound('Agent');

  if (!installed.scopes.includes('agents:run'))
    throw fail('SCOPE_REQUIRED', `${plugin} has no approval to run agents here (agents:run)`);

  return installed.manifest.api?.url ?? null;
};

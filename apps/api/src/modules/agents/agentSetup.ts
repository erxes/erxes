import { defineExtension, GenerationTask, hook, section } from '@earendil-works/pi-durable';
import type { AgentBlock, PluginAgentAudience } from '@erxes/core-contract';
import { type agents, customers, type Db } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { apiTools } from '~/modules/apiTools/agentTools';
import { modelKey, withServedModel } from '~/modules/assistant/connections.service';
import { modelsFor } from '~/modules/assistant/providers';
import { WEB_RESEARCH_GUIDE } from './skills/webResearch';
import { webTools } from '~/modules/web/webTools';
import type { Agent, AgentScope, UsedBy } from './agent';
import { type AgentAccess, agentApi } from './agentApi';
import { type AgentOwner, agentMind } from './agentMind';
import { runEntries, showTool, shownBlocks } from './blocks';
import { KNOWLEDGE_GUIDE, knowledgeTool } from './knowledgeTool';
import { failureGuard, handOffOf, handOffTool, replyOf, type RunUsage, usageOf } from './runs';

const OFFER_A_PERSON = `When you can't tell what the customer means, ask one short question. When you don't know the answer, say so plainly, tell them what you do know, and ask if they'd like a person to help. Never call handOff just because you don't know something, aren't sure of it or need it confirmed. Call it only when the customer asks for a person or says yes to one, or when your instructions above say to hand over in that case, with the reason for the team and one short line telling the customer, in their language, that a person will reply. Never ask a question in the turn you call it.`;

const API_GUIDE = `Use searchApi to find what you can do and callApi to do it. Never make up prices, stock, dates or order details: read them from the API or your instructions. Money from the API is in its currency's smallest unit, as erxes keeps it: divide by 100 before you show it, so 150000 MNT is ₮1,500 and 134000 USD is $1,340. To show a product, a picture or a payment link, call show with what they gave you. When a call is refused or fails and no other call does the job, don't try it again: call handOff with the reason for the team and one short line telling the customer, in their language, that a person will reply. ${OFFER_A_PERSON}`;

const INSTRUCTIONS_ONLY = `Answer from your instructions above: they are all you know. Never make up prices, dates or details they don't give. ${OFFER_A_PERSON}`;

const KNOWLEDGE_ONLY = `Answer from your instructions above and from searchKnowledge: they are all you know. Never make up prices, dates or details they don't give. ${OFFER_A_PERSON}`;

const GUIDE = `Keep replies short and plain, in the customer's language. Never tell the customer about permissions, access, errors or how you work. When the customer asks for a person, call handOff.`;

const TEAM_API_GUIDE = `Use searchApi to find what you can do and callApi to do it. Never make up records, numbers, dates or ids: read them from the API or your instructions. Money from the API is in its currency's smallest unit, as erxes keeps it: divide by 100 before you show it, so 150000 MNT is ₮1,500. When a call is refused, don't try it again: tell the member which permission it needs and who lacks it, as the refusal says, so they can ask an owner. When nothing you can call does the job, call handOff with the reason.`;

const TEAM_INSTRUCTIONS_ONLY = `Answer from your instructions above: they are all you know. Never make up records, numbers or dates they don't give. When they don't answer the question, say so plainly.`;

const TEAM_KNOWLEDGE_ONLY = `Answer from your instructions above and from searchKnowledge: they are all you know. Never make up records, numbers or dates they don't give. When neither answers the question, say so plainly.`;

const TEAM_GUIDE = `You talk with a member of the team, in their language. Keep replies short and plain. You may name records, fields and permissions as erxes calls them.`;

const APPROVAL_GUIDE = `Some calls wait for a person. When callApi answers WAITING_FOR_APPROVAL, nothing was done: tell the customer in one short line, in their language, that you asked a teammate and will write here once they answer. Never say it is done, and don't call handOff for it.`;

const GUIDES = {
  customer: {
    api: API_GUIDE,
    knowledgeOnly: KNOWLEDGE_ONLY,
    instructionsOnly: INSTRUCTIONS_ONLY,
    guide: GUIDE,
  },
  team: {
    api: TEAM_API_GUIDE,
    knowledgeOnly: TEAM_KNOWLEDGE_ONLY,
    instructionsOnly: TEAM_INSTRUCTIONS_ONLY,
    guide: TEAM_GUIDE,
  },
};

/** Read each turn, so a booking agent turns "next Friday" into a date. */
const todayLine = (now: Date) =>
  `Today is ${now.toISOString().slice(0, 10)} (UTC). Work out dates such as "next Friday" from it, and read them back with the year.`;

const GUEST_GUIDE = `You talk with a visitor of the portal. Its routes (names with ":portal:") work for anyone: products, carts and checkout. A visitor who hasn't signed in has no orders of their own to see.`;

const CUSTOMER_GUIDE = `You are talking with one customer of the portal. Their own orders, bookings and profile are under the portal and customer procedures (names with ":portal:" or ":customer:"), which act as them. Never look up other customers' records. Use the name, phone and email below for orders and ask only for what is missing. Confirm the phone before checkout: delivery depends on it.`;

const known = (value: string | null) => value?.trim() || 'not known';

/** Who the customer is, as core keeps them: their name, phone and email, nothing more. */
const customerLine = async (client: Db, id: string) => {
  const [customer] = await client
    .select({
      firstName: customers.firstName,
      lastName: customers.lastName,
      primaryPhone: customers.primaryPhone,
      primaryEmail: customers.primaryEmail,
    })
    .from(customers)
    .where(eq(customers.id, id))
    .limit(1);

  if (!customer) return null;

  const name = [customer.firstName, customer.lastName].filter(Boolean).join(' ');

  return `The customer is ${known(name)}. Phone: ${known(customer.primaryPhone)}. Email: ${known(customer.primaryEmail)}.`;
};

/**
 * What a run ended with: the reply, what it showed, why it gave the conversation to a person, and
 * the tokens it used.
 */
interface AgentRunEnd {
  answer: string;
  blocks: AgentBlock[];
  handOff: { reason: string } | null;
  usage: RunUsage;
}

/**
 * What an agent runs with, wherever it is kept: its instructions, model, web tools and portal as
 * an admin made agent's row holds them, its team preview or external key, the
 * customer the conversation is with, and who hears each run's end.
 */
export type AgentDefinition = Pick<
  typeof agents.$inferSelect,
  'instructions' | 'provider' | 'model' | 'web' | 'memory'
> &
  AgentAccess & {
    owner: AgentOwner;
    trusted: boolean;
    actorUserId?: string | null;
    usedBy: UsedBy;
    audience: PluginAgentAudience;
    searchKnowledge?: (query: string) => Promise<unknown>;
    finished?: (end: AgentRunEnd) => Promise<unknown>;
  };

/**
 * The engine's setup for an agent's conversation, in `tx`, the organisation's transaction: the
 * model, the API as its current caller, unattended (and the portal's routes with one), web tools,
 * `show`, `handOff` and the failure guard. Made and plugin agents both run on it.
 */
export const agentSetup = async (tx: Db, scope: AgentScope, definition: AgentDefinition) => {
  const key = await modelKey(tx, {
    provider: definition.provider ?? undefined,
    model: definition.model ?? undefined,
    actorUserId: definition.actorUserId,
    usedBy: definition.usedBy,
  });

  const { portal, customerId, tools: access } = await agentApi(tx, scope, definition);
  const customer = customerId ? await customerLine(tx, customerId) : null;
  const tools = access ? apiTools(access) : [];

  const guides = GUIDES[definition.audience];
  const { finished, searchKnowledge } = definition;

  const instructions = [
    definition.instructions,
    guides[access ? 'api' : searchKnowledge ? 'knowledgeOnly' : 'instructionsOnly'],
    ...(searchKnowledge ? [KNOWLEDGE_GUIDE] : []),
    guides.guide,
    ...(access && definition.guard ? [APPROVAL_GUIDE] : []),
    todayLine(new Date()),
    ...(portal && !customerId ? [GUEST_GUIDE] : []),
    ...(customerId ? [CUSTOMER_GUIDE, customer ?? ''] : []),
    ...(definition.web ? [WEB_RESEARCH_GUIDE] : []),
  ];

  const mind = await agentMind(tx, {
    orgId: scope.orgId,
    owner: definition.owner,
    memory: definition.memory,
    trusted: definition.trusted,
    customerId: definition.customerId,
    audience: definition.audience,
  });

  const extension = defineExtension({
    name: 'made-agent',
    tools: [
      ...tools,
      ...(searchKnowledge ? [knowledgeTool(searchKnowledge)] : []),
      ...(definition.web ? webTools : []),
      ...mind.tools,
      showTool,
      handOffTool,
    ],
    sections: [section('agent', () => instructions.join('\n\n'), { tag: false }), ...mind.sections],
    hooks: [
      failureGuard,
      hook(GenerationTask, {
        afterRun: async (run, api) => {
          if (!finished) return undefined;

          const entries = await runEntries(api, run.first, run.last);

          await finished({
            answer: replyOf(entries, run.answer),
            blocks: shownBlocks(entries),
            handOff: handOffOf(entries),
            usage: usageOf(entries),
          });

          return undefined;
        },
      }),
    ],
  });

  return { key, extension, usedBy: definition.usedBy, shouldReopen: mind.shouldReopen };
};

export const servedSetup = async (
  setup: Awaited<ReturnType<typeof agentSetup>>,
): ReturnType<Agent['setup']> => {
  const key = await withServedModel(setup.key);
  const { extension } = setup;

  return {
    models: modelsFor([key]),
    extensions: [extension],
    usedBy: setup.usedBy,
    agent: { extensions: [extension], model: { provider: key.provider, modelId: key.model } },
    shouldReopen: setup.shouldReopen,
  };
};

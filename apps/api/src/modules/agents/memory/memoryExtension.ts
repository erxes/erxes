import { section } from '@earendil-works/pi-durable';
import { MemoryContent, MemoryKey } from '@erxes/core-contract/agentMemory';
import { withOrg } from '@erxes/core-db';
import { z } from 'zod';
import { describeError, refusal } from '~/modules/apiTools/results';
import { agentTool } from '../tool';
import { forgetMemory, type MemoryScope, recentMemories, saveMemory } from './memory.service';

export interface MemorySetup extends MemoryScope {
  orgId: string;
  enabled: boolean;
  canWrite: boolean;
  isEnabled?: () => Promise<boolean>;
}

const MEMORY_OFF = refusal('MEMORY_OFF', 'Memory is turned off');

const enabledNow = (setup: MemorySetup) =>
  setup.isEnabled ? setup.isEnabled() : Promise.resolve(setup.enabled);

const PROMPT_ROWS = 40;

const PROMPT_CHARS = 4000;

const WRITE_RULES = `Keep this memory up to date yourself, without asking first. Call remember when the person shares something that will matter in later conversations: a preference, a recurring workflow, their role or context, a formatting rule or a business fact. Use a short stable key such as reply-language, so a new fact replaces the old one. Call forget when a remembered fact is outdated or they ask you to forget it. Never remember one-off task details, and never passwords, API keys, tokens or other secrets.`;

const READ_RULES = `These facts were remembered from earlier conversations. Use them, but what the person says now wins.`;

const linesOf = (rows: { key: string; content: string }[], budget: { left: number }) =>
  rows.flatMap(({ key, content }) => {
    const line = `- ${key}: ${content}`;

    if (line.length > budget.left) return [];

    budget.left -= line.length;

    return [line];
  });

const memoryText = async (setup: MemorySetup) => {
  if (!(await enabledNow(setup))) return undefined;

  const rows = await withOrg(setup.orgId, (tx) => recentMemories(tx, setup, PROMPT_ROWS));
  const budget = { left: PROMPT_CHARS };

  const general = linesOf(
    rows.filter((row) => row.customerId === null),
    budget,
  );

  const customer = linesOf(
    rows.filter((row) => row.customerId !== null),
    budget,
  );

  const facts =
    setup.customerId === null
      ? general
      : [
          'General:',
          ...(general.length ? general : ['- none']),
          'This customer:',
          ...(customer.length ? customer : ['- none']),
        ];

  return [
    READ_RULES,
    ...(setup.canWrite ? [WRITE_RULES] : []),
    facts.length ? facts.join('\n') : 'Nothing is remembered yet.',
  ].join('\n\n');
};

const memoryTools = (setup: MemorySetup) => [
  agentTool({
    name: 'remember',
    description:
      'Remember a durable fact for later conversations. The same key replaces what was remembered under it.',
    input: z.object({
      key: MemoryKey.describe('A short slug such as reply-language or price-currency'),
      content: MemoryContent.describe('The fact in one plain sentence'),
    }),
    execute: async ({ key, content }) => {
      if (!(await enabledNow(setup))) return MEMORY_OFF;

      return withOrg(setup.orgId, async (tx) => {
        const row = await saveMemory(tx, setup, { key, content }, 'agent');

        return { ok: true as const, key: row.key, content: row.content };
      }).catch(describeError);
    },
  }),
  agentTool({
    name: 'forget',
    description: 'Forget a remembered fact by its key.',
    input: z.object({ key: MemoryKey }),
    execute: async ({ key }) => {
      if (!(await enabledNow(setup))) return MEMORY_OFF;

      return withOrg(setup.orgId, async (tx) => ({
        ok: true as const,
        key,
        forgot: await forgetMemory(tx, setup, key),
      }));
    },
  }),
];

export const memoryExtension = (setup: MemorySetup) => ({
  tools: setup.enabled && setup.canWrite ? memoryTools(setup) : [],
  sections: setup.enabled ? [section('memory', () => memoryText(setup))] : [],
  shouldReopen: async () => (await enabledNow(setup)) !== setup.enabled,
});

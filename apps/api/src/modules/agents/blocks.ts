import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, EntryId, EntryRecord } from '@earendil-works/pi-durable';
import { AGENT_BLOCKS_MAX, AgentBlock } from '@erxes/core-contract';
import { z } from 'zod';
import { answerText, toolCallsOf } from './agent';
import { agentTool } from './tool';

const SHOW = 'show';

const ShowInput = z.object({ blocks: z.array(AgentBlock).min(1).max(AGENT_BLOCKS_MAX) });

/** Pictures, products, links and payment pages the customer sees below the answer. */
export const showTool = agentTool({
  name: SHOW,
  description:
    'Show the customer pictures, products, links or a payment page below your answer: a product with its photo, price and page, or the link to pay for an order. Take every URL and price from an API result or your instructions, never make one up. Call it before your final answer; your answer text should not repeat the URLs.',
  input: ShowInput,
  execute: ({ blocks }) => ({ shown: blocks.length }),
});

/** The most entries one run reads back for what it showed and called. */
export const RUN_ENTRIES_MAX = 200;

/** One run's entries, from its input to its answer (or the newest), oldest first. */
export const runEntries = async (
  reader: Pick<Conversation, 'entries'>,
  first: EntryId,
  last?: EntryId,
) => {
  const query =
    last === undefined
      ? ({ minEntryId: first, order: 'ascending' } as const)
      : ({ minEntryId: first, maxEntryId: last, order: 'ascending' } as const);

  return (await reader.entries(query, RUN_ENTRIES_MAX, undefined, BACKGROUND_CONTEXT)).items;
};

/** What the agent showed in these entries through `show`, in order, each block once. */
export const shownBlocks = (entries: readonly EntryRecord[]) => {
  const shown = toolCallsOf(entries).flatMap((call) => {
    if (call.name !== SHOW) return [];

    const input = ShowInput.safeParse(call.arguments);

    return input.success ? input.data.blocks : [];
  });

  return [...new Map(shown.map((block) => [JSON.stringify(block), block])).values()].slice(
    0,
    AGENT_BLOCKS_MAX,
  );
};

const UI_CHECK = '[UI check]';
const WORD_LIMIT = '[Word limit]';
const UI_BLOCK = /<a2ui>[\s\S]*?(?:(?<!`)<\/a2ui>|$)/g;

type UserContent = Extract<NonNullable<EntryRecord['model']>[number], { role: 'user' }>['content'];

const startsWithMarker = (content: UserContent, marker: string) =>
  typeof content === 'string'
    ? content.startsWith(marker)
    : content.some((part) => part.type === 'text' && part.text.startsWith(marker));

const hasMarker = (entry: EntryRecord, marker: string) =>
  entry.model?.some(
    (message) => message.role === 'user' && startsWithMarker(message.content, marker),
  ) ?? false;

/**
 * When a reply's interface failed and core asked for the corrected block alone (`[UI check]`),
 * combine the kept prose from the entry before the check with the repaired block.
 */
export const replyWithUiFix = (entries: readonly EntryRecord[], answer: EntryId) => {
  const index = entries.findIndex((entry) => entry.id === answer);
  const text = answerText(index < 0 ? undefined : entries[index]);

  if (index < 0 || !text.includes('<a2ui>')) return text;

  const before = entries.slice(0, index);
  const shortened = before.findLastIndex((entry) => hasMarker(entry, WORD_LIMIT));
  const scope = shortened < 0 ? before : before.slice(shortened + 1);
  const checked = scope.findLastIndex((entry) => hasMarker(entry, UI_CHECK));

  if (checked < 0) return text;

  const prior = scope
    .slice(0, checked)
    .findLast((entry) => entry.model?.some((message) => message.role === 'assistant'));

  const prose = answerText(prior)
    .replaceAll(UI_BLOCK, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!prose) return text;

  const repaired = text.match(UI_BLOCK)?.join('\n\n').trim();

  return repaired ? `${prose}\n\n${repaired}` : prose;
};

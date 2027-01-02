import type { ConversationView } from '@earendil-works/pi-durable';
import { aiUsage, withOrg } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { chat, follow, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { useErxesGateway } from './erxesGateway';
import { type ChatRequest, systemOf, textOf as contentOf } from './fakeModel';
import { useTwoOrgs } from './support';

const isSummary = (request: ChatRequest) => systemOf(request).includes('context summarization');

/** The summary is in the conversation, so the next request sends it. */
const isSummarised = (view: ConversationView) =>
  view.entries.some((entry) => entry.head !== undefined);

const sentText = (request: ChatRequest | undefined) =>
  request?.messages.map((message) => contentOf(message.content)).join('\n') ?? '';

/** Together more than the recent tokens a summary keeps word for word. */
const REPORTS = ['North', 'East', 'South', 'West'].map(
  (side) => `${side}: ${'stock report line '.repeat(1600)}`,
);

describe('a long assistant chat', () => {
  useTestDatabase();

  const t = useTwoOrgs();

  const served = useErxesGateway(t, ['erxes-ai']);

  let gateway: ReturnType<typeof served>;

  beforeAll(() => {
    gateway = served();
  });

  const say = (text: string, threadId?: string) =>
    chat(t.member(), {
      message: userMessage(text),
      provider: 'erxes',
      model: 'erxes-ai',
      ...(threadId ? { threadId } : {}),
    });

  const talk = async (prompt: number) => {
    const before = gateway.chats().length;

    gateway.script((request) =>
      isSummary(request)
        ? { text: 'They asked about the blue warehouse.', tokens: { prompt: 777, completion: 7 } }
        : { text: 'Noted', tokens: { prompt, completion: 10 } },
    );

    const { threadId } = await say('Look at the blue warehouse');

    for (const report of REPORTS) await say(report, threadId);

    if (prompt > 128_000) await follow(t.member(), threadId, isSummarised);

    const { view } = await say('Go on', threadId);

    expect(textOf(view)).toBe('Noted');

    return {
      threadId,
      summaries: gateway.chats().slice(before).filter(isSummary).length,
      last: sentText(
        gateway
          .chats()
          .slice(before)
          .findLast((request) => !isSummary(request)),
      ),
    };
  };

  it('sends a summary instead of its older messages past 128k tokens', async () => {
    const { last, threadId } = await talk(130_000);

    expect(last).toContain('They asked about the blue warehouse.');
    expect(last).not.toContain('Look at the blue warehouse');
    expect(last).toContain('Go on');

    const used = await withOrg(t.ids.org, (tx) =>
      tx
        .select({ inputTokens: aiUsage.inputTokens, outputTokens: aiUsage.outputTokens })
        .from(aiUsage)
        .where(eq(aiUsage.conversation, threadId)),
    );

    expect(used).toContainEqual({ inputTokens: 777, outputTokens: 7 });
  });

  it('sends every message below that', async () => {
    const { last, summaries } = await talk(100_000);

    expect(summaries).toBe(0);
    expect(last).toContain('Look at the blue warehouse');
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import {
  CHAT_WORD_LIMIT,
  countWords,
  visibleWordCount,
  WORD_LIMIT_CHECK,
} from '~/modules/assistant/wordBudget';
import { chat, textOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0099';

const repeatWords = (count: number, word = 'alpha') =>
  Array.from({ length: count }, (_, index) => `${word}${index}`).join(' ');

describe('chat visible word budget', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const ask = (text: string) => chat(t.owner(), { message: userMessage(text), model: 'kimi-k3' });

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('counts prose and visible words inside A2UI components, excluding component syntax', () => {
    expect(countWords('Done. 3 deals closed.')).toBe(4);
    expect(countWords('Сайн уу? [[ref:k2Xp9aQ0vB7LmN4rT]] бэлэн.')).toBe(4);

    const compact = [
      'Done.',
      '',
      '<a2ui>',
      'surface("kpi-row")',
      'root = Column([stats, next])',
      'stats = Row([Stat("Revenue", "$4.2M", "+18%", "good"), Stat("Deals", "142")])',
      'next = Suggestions(["Monthly trend", "Top deals"])',
      '</a2ui>',
    ].join('\n');

    expect(visibleWordCount(compact)).toEqual({ total: 10, prose: 1, ui: 9 });
  });

  it('counts words inside Table cells, Video metadata, and bound dataModel text', () => {
    const surface = [
      '<a2ui>',
      'surface("deals-summary")',
      '$/notes = ["One quick note"]',
      '$/draft = "Prefilled draft text"',
      'root = Column([table, vid, note, input])',
      'table = Table([{label: "Deal"}, {label: "Amount", align: "end"}], [["Databricks", "$4.0B"], ["Savitar", "$45M"]], "Top Deals")',
      'vid = Video("/core/v1/files/F99/download", "Q4 Reel", "15s · 16:9", _, "16:9")',
      'note = Text($/notes/0)',
      'input = TextField("Summary", $/draft)',
      '</a2ui>',
    ].join('\n');

    expect(visibleWordCount(surface)).toEqual({ total: 20, prose: 0, ui: 20 });
  });

  it('asks the model once to rewrite when total visible words exceed 100', async () => {
    const verboseTableCell = repeatWords(CHAT_WORD_LIMIT + 15, 'detail');

    model.script((request) => {
      const last = JSON.stringify(request.messages.at(-1)?.content);

      if (last.includes(WORD_LIMIT_CHECK)) {
        return {
          text: 'Updated.\n\n<a2ui>\nsurface("short")\nroot = Stat("Deals", "12")\n</a2ui>',
        };
      }

      return {
        text: [
          'Summary ready.',
          '',
          '<a2ui>',
          'surface("long")',
          `root = Table([{label: "Notes"}], [["${verboseTableCell}"]])`,
          '</a2ui>',
        ].join('\n'),
      };
    });

    const before = model.chats().length;
    const { view } = await ask('Give me a quick update');

    expect(model.chats().length - before).toBe(2);
    expect(JSON.stringify(model.chats().at(-1)?.messages.at(-1)?.content)).toContain(
      WORD_LIMIT_CHECK,
    );
    expect(textOf(view)).toContain('Stat("Deals", "12")');
  });

  it('stops after one rewrite attempt if the reply is still over 100 words', async () => {
    model.script(() => ({ text: repeatWords(CHAT_WORD_LIMIT + 20) }));

    const before = model.chats().length;

    await ask('Long answer');

    expect(model.chats().length - before).toBe(2);
  });
});

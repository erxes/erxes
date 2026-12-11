import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { chat, errorsOf, resultsOf, textOf } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, lastToolResult, type Script, userTextOf } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0046';

const showThen =
  (input: Record<string, unknown>): Script =>
  (request) =>
    lastToolResult(request) === null ? { tool: 'showOnPage', input } : { text: 'On your screen.' };

const onPage = (text: string, data: Record<string, unknown>) => ({
  parts: [
    { type: 'text', text },
    { type: 'data-page', data },
  ],
});

const TOUR = {
  kind: 'tour',
  title: 'The Customers page',
  path: '/contacts/customers',
  steps: [
    { label: 'All customers', title: 'Your saved views' },
    { label: 'Companies', title: 'Companies next', advance: 'click' },
    { path: '/contacts/companies', label: 'Add Company', title: 'Add a company' },
  ],
};

describe('assistant page actions', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const ask = (text: string) =>
    chat(t.owner(), {
      model: 'kimi-k3',
      message: onPage(text, {
        path: '/contacts/customers',
        fields: [{ name: 'firstName', label: 'First name' }],
        controls: ['Add Customer', 'Filter', 'Companies'],
      }),
    });

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('tells the model the buttons and form fields it can point at or fill', async () => {
    model.script(() => ({ text: 'Here.' }));

    await ask('Where do I add a customer?');

    const seen = userTextOf(model.chats().at(-1));

    expect(seen).toContain('["Add Customer","Filter","Companies"]');
    expect(seen).toContain('{"name":"firstName","label":"First name"}');
  });

  it('hands the panel a tour across pages, steps waiting for Next unless told to wait for a press', async () => {
    model.script(showThen(TOUR));

    const { view } = await ask('Give me a tour');

    expect(resultsOf(view, 'showOnPage')).toEqual([TOUR]);
    expect(textOf(view)).toBe('On your screen.');
  });

  it('refuses a point with nothing to point at and a fill with no values', async () => {
    model.script(showThen({ kind: 'point', title: 'Here', path: '/contacts/customers' }));

    const point = await ask('Where?');

    model.script(showThen({ kind: 'fill', title: 'Fill it', path: '/contacts/customers' }));

    const fill = await ask('Fill it');

    expect(resultsOf(point.view, 'showOnPage')).toEqual([expect.stringContaining('row or label')]);
    expect(resultsOf(fill.view, 'showOnPage')).toEqual([expect.stringContaining('values')]);
    expect(errorsOf(fill.view, 'showOnPage')).toHaveLength(1);
  });
});

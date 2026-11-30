// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { click, panel, render, setUpPlugins, unmount } from './pluginRecordHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => ({
    CONFIG: (await import('./pluginRecordHarness')).CONFIGS[id],
  }),
}));

// Core's fields: one per record type, named for it.
const LABELS = new Map([
  ['tasks.task', 'Due on'],
  ['tasks.bug', 'Steps to reproduce'],
  ['tasks.idea', 'Who it helps'],
  ['tasks.chore', 'How often'],
]);

/** The record types whose fields core was asked for. */
const asked: string[] = [];

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

beforeAll(async () => {
  await setUpPlugins();

  // Core answers for fields and their groups; the plugin registry stays offline.
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://core.test');

    if (url.pathname.endsWith('/data-field-groups')) return json({ data: [] });

    if (!url.pathname.endsWith('/data-fields')) throw new Error('offline');

    const recordType = url.searchParams.get('recordType') ?? '';
    const label = LABELS.get(recordType) ?? '';

    asked.push(recordType);

    const field = { recordType, key: 'f', label, type: 'text', status: 'active', settings: {} };

    return json({ data: [{ ...field, id: `${recordType}-f` }] });
  });
});

afterEach(unmount);

/** The record's Fields tab, once it shows. */
const fieldsTab = async (contentType: string, contentId: string) => {
  const container = await render(`/tasks?panel=/detail/${contentType}/${contentId}`);

  await vi.waitFor(() =>
    expect(container.querySelector('[data-panel-tab="fields"]')).not.toBeNull(),
  );
  await click(container.querySelector('[data-panel-tab="fields"]'));

  return container;
};

describe('a plugin record’s Fields tab', () => {
  it.each([
    ['its type’s fields', 'tasks:task', 't1', 'Due on'],
    ['the fields of the type its record is on', 'tasks:request', 'r1', 'Steps to reproduce'],
    ['another record’s own type’s fields', 'tasks:request', 'r2', 'Who it helps'],
  ])('shows %s', async (_case, contentType, contentId, label) => {
    const container = await fieldsTab(contentType, contentId);

    await vi.waitFor(() => expect(panel(container)).toContain(label));
    expect([...LABELS.values()].filter((text) => panel(container).includes(text))).toEqual([label]);
  });

  it('shows no fields, and no error, for a type the plugin doesn’t list', async () => {
    const container = await fieldsTab('tasks:request', 'r3');

    // Long enough for the record's type, and fields it would wrongly ask for, to arrive.
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(asked).not.toContain('tasks.chore');
    expect(panel(container)).not.toContain('How often');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});

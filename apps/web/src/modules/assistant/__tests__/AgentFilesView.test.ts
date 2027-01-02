// @vitest-environment happy-dom
import type { AgentFile } from '@erxes/core-contract';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';
import { agentFileAt } from './agentFile';
import { chatBeside, press, seen, tabsOf } from './sidepanelHarness';

vi.mock('~/modules/auth/session', () => ({ useCan: () => () => true }));

const BRIEF = agentFileAt('reports/2026-12/morning-brief.md', {
  writtenBySubagent: 'Write the brief',
});

const LEADS = agentFileAt('analysis/leads-scored.json', { contentType: 'application/json' });

const SHEET = agentFileAt('exports/q4-metrics.xlsx', { summary: 'Metrics of the quarter' });

const CHART = agentFileAt('exports/chart.png', { contentType: 'image/png' });

const TEXTS: Record<string, string> = {
  [BRIEF.id]: '# Good morning\n\nTwo orders wait.',
  [LEADS.id]: '{"leads":2}',
};

const server = {
  files: [] as AgentFile[],
  asked: [] as (string | null)[],
  deleted: [] as string[],
  saved: [] as unknown[],
  wide: true,
};

/** The upload's bytes, which go to storage and not to core. */
class StorageRequest {
  status = 200;
  upload = new EventTarget();
  private loaded: (() => void) | undefined;

  open() {
    return undefined;
  }

  setRequestHeader() {
    return undefined;
  }

  addEventListener(event: string, listener: () => void) {
    if (event === 'load') this.loaded = listener;
  }

  send() {
    this.loaded?.();
  }
}

const contentOf = (id: string) => {
  const text = TEXTS[id];

  return text === undefined
    ? { previewable: false, contentType: 'application/octet-stream' }
    : { previewable: true, truncated: false, contentType: 'text/plain', text };
};

const stored = (name: string) => ({
  id: 'stored-1',
  name,
  contentType: 'text/plain',
  size: 5,
  status: 'ready',
  url: '/core/v1/files/stored-1/download',
});

const answer = async (request: Request) => {
  const { pathname, searchParams } = new URL(request.url);
  const path = decodeURIComponent(pathname.replace('/core/v1', ''));

  if (path === '/assistant/files' && request.method === 'GET') {
    server.asked.push(searchParams.get('actsAs'));

    return { data: server.files };
  }

  if (path === '/assistant/files') {
    const body = z.looseObject({ path: z.string() }).parse(await request.json());
    const file = agentFileAt(body.path);

    server.saved.push(body);
    server.files = [...server.files, file];

    return file;
  }

  const id = path.replace('/assistant/files/', '').replace(/\/content$/, '');

  if (path.endsWith('/content')) return contentOf(id);

  if (request.method === 'DELETE') {
    server.deleted.push(id);
    server.files = server.files.filter((file) => file.id !== id);

    return { ok: true };
  }

  return path === '/files'
    ? { file: stored('notes.txt'), upload: { url: 'http://storage.test/1', headers: {} } }
    : stored('notes.txt');
};

beforeAll(async () => {
  await setUpSettings();
  vi.stubGlobal('fetch', async (request: Request) => Response.json(await answer(request)));
  vi.stubGlobal('XMLHttpRequest', StorageRequest);
  vi.stubGlobal('matchMedia', () => ({
    matches: server.wide,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}, 30_000);

beforeEach(() => {
  Object.assign(server, {
    files: [BRIEF, LEADS, SHEET, CHART],
    asked: [],
    deleted: [],
    saved: [],
    wide: true,
  });
});

afterEach(unmount);

/** A blank chat with the employee, its side panel open on the files. */
const open = async (text: string) => {
  await mount('/ai-team/agent-1', 'The chat', await chatBeside({ threadId: null }));
  await press('Side panel');
  await seen(document.body, text);

  return document.body;
};

const rows = (page: ParentNode) =>
  [...page.querySelectorAll('nav button')].map((row) => row.getAttribute('title'));

const search = (page: ParentNode, text: string) =>
  act(async () => {
    const field = page.querySelector<HTMLInputElement>('input[type="search"]');

    if (!field) throw new Error('No search field');

    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe("an agent's files", () => {
  it("shows the employee's files as a tree in the panel beside its chat", async () => {
    const page = await open('leads-scored.json');

    expect(server.asked).toEqual(['user-9']);
    expect(rows(page)).toEqual([
      'analysis',
      'analysis/leads-scored.json',
      'exports',
      'exports/chart.png',
      'exports/q4-metrics.xlsx',
      'reports/2026-12',
      'reports/2026-12/morning-brief.md',
    ]);
    expect(page.textContent).toContain('reports / 2026-12');
    expect(tabsOf()).toEqual(['[Files]']);
  });

  it('opens each file in a tab of its own, and keeps the tree as it was left', async () => {
    const page = await open('leads-scored.json');

    await search(page, 'leads');
    await press('leads-scored.json', page);
    await seen(page, '"leads": 2');
    expect(tabsOf()).toEqual(['Files', '[leads-scored.json]']);

    await press('Files');
    await press('leads-scored.json', page.querySelector('nav') ?? page);
    expect(tabsOf()).toEqual(['Files', '[leads-scored.json]']);

    await press('Close leads-scored.json');
    expect(tabsOf()).toEqual(['[Files]']);
    expect(rows(page)).toEqual(['analysis', 'analysis/leads-scored.json']);
  });

  it('folds a folder, which a search opens again', async () => {
    const page = await open('leads-scored.json');

    await press('reports / 2026-12', page);
    expect(rows(page)).not.toContain('reports/2026-12/morning-brief.md');

    await search(page, 'brief');
    expect(rows(page)).toEqual(['reports/2026-12', 'reports/2026-12/morning-brief.md']);

    await search(page, 'invoice');
    expect(page.textContent).toContain('No files match your search');
  });

  it('reads Markdown laid out or raw, and names the sub-agent that wrote it', async () => {
    const page = await open('leads-scored.json');

    await act(async () => page.querySelector<HTMLElement>(`[title="${BRIEF.path}"]`)?.click());
    await vi.waitFor(() => expect(page.querySelector('h1')?.textContent).toBe('Good morning'));
    expect(page.textContent).toContain('Sub-agent: Write the brief');
    expect(page.querySelector('a[download]')?.getAttribute('href')).toBe(BRIEF.downloadPath);

    await press('Raw', page);
    expect(page.querySelector('pre')?.textContent).toBe(TEXTS[BRIEF.id]);
  });

  it('shows a picture, and what a file without a preview is', async () => {
    const page = await open('leads-scored.json');

    await press('chart.png', page);
    await vi.waitFor(() =>
      expect(page.querySelector('img')?.getAttribute('src')).toBe(
        `/core/v1/files/${encodeURIComponent(CHART.fileId)}/download`,
      ),
    );

    await press('q4-metrics.xlsx', page);
    await seen(page, 'Metrics of the quarter');
    expect(page.querySelector('pre')).toBeNull();
  });

  it('covers the chat on a phone, until it is closed', async () => {
    server.wide = false;

    await open('leads-scored.json');

    const sheet = document.querySelector('[role="dialog"]');

    expect(sheet?.textContent).toContain('leads-scored.json');

    await press('Close side panel');
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  });

  it('keeps an uploaded file under its own name and opens it', async () => {
    server.files = [];

    const page = await open('No files yet');
    const picker = page.querySelector<HTMLInputElement>('input[type="file"]');

    if (!picker) throw new Error('No file field');

    Object.defineProperty(picker, 'files', { value: [new File(['hello'], 'notes.txt')] });
    await act(async () => picker.dispatchEvent(new Event('change', { bubbles: true })));

    await vi.waitFor(() => expect(rows(page)).toEqual(['notes.txt']));
    expect(server.saved).toEqual([{ actsAs: 'user-9', path: 'notes.txt', fileId: 'stored-1' }]);
    await vi.waitFor(() => expect(page.querySelector('h2')?.textContent).toBe('notes.txt'));
    expect(tabsOf()).toEqual(['Files', '[notes.txt]']);
  });

  it('asks before it deletes a file, then closes its tab', async () => {
    const page = await open('leads-scored.json');

    await press('leads-scored.json', page);
    await seen(page, '"leads": 2');
    await press('Delete', page);
    await seen(document.body, 'Delete analysis/leads-scored.json?');
    expect(server.deleted).toEqual([]);

    const dialog = document.querySelector('[role="alertdialog"], [role="dialog"]');

    if (!dialog) throw new Error('No question');

    await press('Delete', dialog);
    await vi.waitFor(() => expect(rows(page)).not.toContain(LEADS.path));
    expect(server.deleted).toEqual([LEADS.id]);
    expect(tabsOf()).toEqual(['[Files]']);
  });
});

// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { AssistantTurn } from '../AssistantTurn';
import { transcriptOf } from '../transcriptRows';
import { UserMessage } from '../UserMessage';

let root: Root | null = null;

beforeAll(async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  await Promise.all([i18nReady, import('../ui/UiReply')]);
  await i18n.loadNamespaces('assistant');
}, 30_000);

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

const ACTIONS = { busy: false, onAction: () => undefined, onAsk: () => undefined };

/** The chat these entries make, drawn message by message. */
const draw = async (entries: Record<string, unknown>[]) => {
  const container = document.createElement('div');
  const { messages } = transcriptOf({ entries, docs: {} });

  document.body.append(container);
  root = createRoot(container);

  const shown = messages.map((message) =>
    message.role === 'user'
      ? createElement(UserMessage, {
          key: message.key,
          parts: message.parts,
          postedBy: message.postedBy,
        })
      : createElement(AssistantTurn, { key: message.key, message, last: true, actions: ACTIONS }),
  );

  await act(async () =>
    root?.render(
      createElement(I18nextProvider, { i18n }, createElement(MemoryRouter, null, ...shown)),
    ),
  );

  return container;
};

const asked = (...data: Record<string, unknown>[]) => ({ id: 1, kind: 'assistant.user', data });

const said = (id: number, text: string) => ({
  id,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content: [{ type: 'text', text }], stopReason: 'stop' }],
});

const checked = (id: number) => ({
  id,
  kind: 'pi.user',
  model: [{ role: 'user', content: '[UI check] The panel could not draw an interface block.' }],
});

const card = (surface: string, nextRun: string, end = '</a2ui>') =>
  [
    '<a2ui>',
    `surface("${surface}")`,
    'root = Column([employee])',
    `employee = AgentCard("agent1", "Catalog Auditor", "Flags gaps", "active", "Every 10 min", "${nextRun}")`,
    end,
  ].join('\n');

const count = (container: HTMLElement, text: string) =>
  container.textContent.split(text).length - 1;

const button = (container: HTMLElement, name: string) =>
  [...container.querySelectorAll('button')].find((each) => each.textContent === name);

describe('a chat a workflow started', () => {
  const workflow = {
    type: 'data-automation',
    data: { id: 'flow1', name: 'Catalog audit: missing description or price' },
  };

  it('names the workflow, linked, and folds its prompt away until asked', async () => {
    const chat = await draw([asked(workflow, { type: 'text', text: 'Audit every product.' })]);
    const link = chat.querySelector('a[href="/automations/flow1"]');

    expect(link?.textContent).toBe('Catalog audit: missing description or price');
    expect(chat.textContent).toContain('Workflow run');
    expect(chat.textContent).not.toContain('Audit every product.');

    const toggle = button(chat, 'Prompt');

    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    await act(async () => toggle?.click());
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(chat.textContent).toContain('Audit every product.');
    expect(chat.querySelector('[aria-label="Copy"]')).not.toBeNull();
  });

  it('offers no prompt when the workflow runs on the instructions alone', async () => {
    const chat = await draw([asked(workflow)]);

    expect(chat.textContent).toContain('Workflow run');
    expect(button(chat, 'Prompt')).toBeUndefined();
  });

  it('keeps what a member wrote as their own message', async () => {
    const chat = await draw([asked({ type: 'text', text: 'Hello there' })]);

    expect(chat.textContent).toContain('Hello there');
    expect(chat.textContent).not.toContain('Workflow run');
  });
});

describe('a reply whose interface was asked for again', () => {
  const broken = `I hired a Catalog Auditor.\n\n${card('one', 'Next run 11:30 UTC', '</a2up>')}\n\nCorrection: the block above should close with \`</a2ui>\`.\n\n${card('two', 'Next run 11:30 UTC')}`;

  it('draws only the new one, and keeps the prose before it', async () => {
    const chat = await draw([
      asked({ type: 'text', text: 'Audit the catalog' }),
      said(21, broken),
      checked(22),
      said(24, card('three', 'Next run 11:30 UTC')),
    ]);

    await vi.waitFor(() => expect(count(chat, 'Catalog AuditorFlags gaps')).toBe(1));
    expect(chat.textContent).toContain('I hired a Catalog Auditor.');
    expect(chat.textContent).not.toContain('`');
    expect(chat.textContent).not.toContain('Correction');
  });

  it('keeps the blocks it has until the new one comes', async () => {
    const chat = await draw([
      asked({ type: 'text', text: 'Audit the catalog' }),
      said(21, card('one', '11:30 UTC')),
      checked(22),
    ]);

    await vi.waitFor(() => expect(count(chat, 'Catalog AuditorFlags gaps')).toBe(1));
  });

  it('keeps a block from an earlier step, which nothing was wrong with', async () => {
    const chat = await draw([
      asked({ type: 'text', text: 'Audit the catalog' }),
      said(20, card('first', 'Tomorrow, 09:00')),
      said(21, broken),
      checked(22),
      said(24, card('three', '11:30 UTC')),
    ]);

    await vi.waitFor(() => expect(count(chat, 'Catalog AuditorFlags gaps')).toBe(2));
    expect(chat.textContent).toContain('Next: Tomorrow, 09:00');
  });

  it('replaces a verbose draft once core asks to shorten it under the word limit', async () => {
    const chat = await draw([
      asked({ type: 'text', text: 'Quick update' }),
      said(30, 'Very long draft essay that exceeded the hundred word chat limit.'),
      {
        id: 31,
        kind: 'pi.user',
        model: [{ role: 'user', content: '[Word limit] Rewrite concisely under 100 words.' }],
      },
      said(32, 'Done. 3 deals closed.'),
    ]);

    expect(chat.textContent).not.toContain('Very long draft essay');
    expect(chat.textContent).toContain('Done. 3 deals closed.');
  });
});

describe('the next run on an AI employee’s card', () => {
  it.each([
    ['Next run 11:30 UTC', 'Next: 11:30 UTC'],
    ['Next: Mon 09:00', 'Next: Mon 09:00'],
    ['next run — tomorrow', 'Next: tomorrow'],
    ['Tomorrow, 09:00', 'Next: Tomorrow, 09:00'],
    ['Next week', 'Next: Next week'],
  ])('reads "%s" as "%s"', async (nextRun, shown) => {
    const chat = await draw([
      asked({ type: 'text', text: 'When does it run?' }),
      said(2, card('one', nextRun)),
    ]);

    await vi.waitFor(() => expect(chat.textContent).toContain(`·${shown}Open profile`));
  });
});

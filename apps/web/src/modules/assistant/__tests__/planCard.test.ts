// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeAll, describe, expect, it } from 'vite-plus/test';
import { i18n, i18nReady } from '~/i18n';
import { AssistantTurn } from '../AssistantTurn';
import { PlanCard } from '../PlanCard';
import type { TurnPlan } from '../planState';
import type { TranscriptMessage } from '../transcriptRows';

let root: Root | undefined;

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  await i18nReady;
  await i18n.loadNamespaces(['assistant']);
});

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const render = async (node: React.ReactElement) => {
  const container = document.createElement('div');

  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(createElement(I18nextProvider, { i18n }, node));
  });

  return container;
};

describe('PlanCard UI rendering', () => {
  it('auto-collapses when completed and expands on click, with zero spinning dots', async () => {
    const plan: TurnPlan = {
      title: 'Lead import',
      steps: [
        { title: 'Validate CSV', status: 'done' },
        { title: 'Create contacts', status: 'done' },
      ],
    };

    const container = await render(createElement(PlanCard, { plan, outcome: 'done' }));

    expect(container.textContent).toContain('Lead import');
    expect(container.textContent).toContain('2/2');
    expect(container.querySelector('.animate-ping')).toBeNull();
    expect(container.querySelector('progress')?.getAttribute('value')).toBe('2');

    const trigger = container.querySelector('button');

    expect(trigger?.getAttribute('aria-expanded')).toBe('false');

    await act(async () => {
      trigger?.click();
    });

    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).toContain('Validate CSV');
    expect(container.textContent).toContain('Create contacts');
  });

  it('stays expanded with honest labels and notes on stopped, failed, and duplicate-title plans', async () => {
    const stoppedPlan: TurnPlan = {
      steps: [
        { title: 'Verify', status: 'done' },
        { title: 'Verify', status: 'in_progress' },
        { title: 'Publish', status: 'failed', note: '403 missing deals.write' },
      ],
    };

    const container = await render(
      createElement(PlanCard, { plan: stoppedPlan, outcome: 'stopped' }),
    );

    expect(container.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.animate-ping')).toBeNull();
    expect(container.textContent).toContain('Stopped');
    expect(container.textContent).toContain('403 missing deals.write');
    expect(container.querySelectorAll('ol > li')).toHaveLength(3);
  });

  it('renders a live pulsing plan inside AssistantTurn even before prose arrives', async () => {
    const message: Extract<TranscriptMessage, { role: 'assistant' }> = {
      role: 'assistant',
      key: 'reply-1',
      rows: [],
      plan: {
        title: 'Payroll check',
        steps: [
          { title: 'Load employees', status: 'done' },
          { title: 'Verify tax rates', status: 'in_progress' },
        ],
      },
      outcome: 'running',
      startedAt: Date.now(),
      endedAt: null,
      entryId: null,
    };

    const container = await render(
      createElement(AssistantTurn, {
        message,
        last: true,
        actions: { busy: true, onAction: () => undefined, onAsk: () => undefined },
      }),
    );

    expect(container.textContent).toContain('Payroll check');
    expect(container.textContent).toContain('Verify tax rates');
    expect(container.querySelector('.animate-ping')).not.toBeNull();
  });
});

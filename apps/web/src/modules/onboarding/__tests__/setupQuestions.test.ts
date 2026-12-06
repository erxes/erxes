// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type * as Files from '~/lib/files';
import type * as Attachments from '~/modules/assistant/attachments';
import {
  AI,
  button,
  callsTo,
  choose,
  click,
  FIRST_QUESTION,
  render,
  reset,
  setUp,
  state,
  text,
  type,
  unmount,
} from './onboardingHarness';

vi.mock('~/modules/auth/session', async () => (await import('./sessionStub')).sessionModule);

const checking = vi.hoisted(() => ({ gate: null as Promise<void> | null }));

vi.mock('~/modules/assistant/attachments', async (original) => {
  const actual = await original<typeof Attachments>();

  return {
    ...actual,
    checkFile: async (file: File) => {
      await checking.gate;

      return actual.checkFile(file);
    },
  };
});

vi.mock('~/lib/files', async (original) => ({
  ...(await original<typeof Files>()),
  uploadFile: (file: File) => Promise.resolve({ id: 'f1', name: file.name }),
}));

beforeAll(setUp);

beforeEach(() => {
  reset();
  checking.gate = null;
});

afterEach(unmount);

const toCustomers = async () => {
  state.providers = [AI];
  await render();
  await click('Continue');
  await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
  await choose('Sales & CRM');
  await click('Continue');
};

const picked = () =>
  document.querySelector('[role="radiogroup"] [aria-checked="true"]')?.textContent;

const csv = (name: string) => new File(['name\nAda'], name, { type: 'text/csv' });

const sentText = () => JSON.stringify(callsTo('/assistant/send')[0]);

const drop = async (...files: File[]) => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');

  if (!input) throw new Error('no file input');

  Object.defineProperty(input, 'files', { value: files, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
};

const finish = async () => {
  await click('Continue');
  await click('Set up my workspace');
  await vi.waitFor(() => expect(callsTo('/assistant/send')).toHaveLength(1));
};

describe('where the customers are today', () => {
  it('waits for a file, then hands the agent the attached data to import', async () => {
    await toCustomers();
    await choose('Spreadsheets or files');

    expect(button('Continue')?.disabled).toBe(true);

    await drop(new File(['name,email\nAda,ada@acme.test'], 'clients.csv', { type: 'text/csv' }));
    await vi.waitFor(() => expect(button('Continue')?.disabled).toBe(false));
    await finish();

    expect(sentText()).toContain('{"type":"data-files","data":{"files":[{"id":"f1"');
    expect(sentText()).toContain('Our customer data is attached. Import every customer from it.');
  });

  it('drops an uploaded file when the owner switches to Nowhere yet', async () => {
    await toCustomers();
    await choose('Spreadsheets or files');
    await drop(new File(['name\nAda'], 'clients.csv', { type: 'text/csv' }));
    await vi.waitFor(() => expect(button('Continue')?.disabled).toBe(false));
    await choose('Nowhere yet');
    await finish();

    expect(sentText()).not.toContain('data-files');
    expect(sentText()).toContain('We have no customers yet.');
  });

  it('moves the choice with the arrow keys', async () => {
    await toCustomers();
    await choose('Another CRM');

    const radio = document.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');

    if (!radio) throw new Error('nothing picked');

    radio.focus();
    await act(async () => {
      radio.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });

    expect(picked()).toMatch(/^Spreadsheets or files/);
    expect(document.activeElement?.textContent).toMatch(/^Spreadsheets or files/);
  });

  it('waits for a file still being checked, and drops it once Nowhere yet is picked', async () => {
    const gate: { open?: () => void } = {};

    checking.gate = new Promise<void>((resolve) => {
      gate.open = resolve;
    });

    await toCustomers();
    await choose('Another CRM');
    await choose('HubSpot');
    await drop(new File(['name\nAda'], 'export.csv', { type: 'text/csv' }));

    expect(button('Continue')?.disabled).toBe(true);

    await choose('Nowhere yet');

    expect(button('Continue')?.disabled).toBe(false);

    await act(async () => {
      gate.open?.();
    });
    await finish();

    expect(sentText()).not.toContain('data-files');
  });

  it('counts files still being checked toward the file limit', async () => {
    const gate: { open?: () => void } = {};

    checking.gate = new Promise<void>((resolve) => {
      gate.open = resolve;
    });

    await toCustomers();
    await choose('Spreadsheets or files');
    await drop(csv('a.csv'), csv('b.csv'), csv('c.csv'));
    await drop(csv('d.csv'), csv('e.csv'), csv('f.csv'));
    await act(async () => {
      gate.open?.();
    });

    await vi.waitFor(() => expect(button('Continue')?.disabled).toBe(false));
    expect(document.querySelectorAll('li[title$=".csv"]')).toHaveLength(5);
  });

  it('asks the agent to connect a named system through MCP or its API', async () => {
    await toCustomers();
    await choose('Another CRM');
    await type(document.querySelector('input[placeholder="HubSpot"]'), 'Close.io');
    await finish();

    expect(sentText()).toContain(
      'Our customers are in Close.io. Connect it through its MCP server or API and import them.',
    );
  });
});

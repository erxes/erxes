// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type * as Files from '~/lib/files';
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

vi.mock('~/lib/files', async (original) => ({
  ...(await original<typeof Files>()),
  uploadFile: (file: File) => Promise.resolve({ id: 'f1', name: file.name }),
}));

beforeAll(setUp);

beforeEach(reset);

afterEach(unmount);

const toCustomers = async () => {
  state.providers = [AI];
  await render();
  await click('Continue');
  await vi.waitFor(() => expect(text()).toContain(FIRST_QUESTION), { timeout: 10_000 });
  await choose('Sales & CRM');
  await click('Continue');
};

const sentText = () => JSON.stringify(callsTo('/assistant/send')[0]);

const drop = async (file: File) => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');

  if (!input) throw new Error('no file input');

  Object.defineProperty(input, 'files', { value: [file], configurable: true });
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

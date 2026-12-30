// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vite-plus/test';
import { render, setUpPlugins, tabNames, unmount } from './pluginRecordHarness';

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async (id: string) => ({
    CONFIG: (await import('./pluginRecordHarness')).CONFIGS[id],
  }),
}));

let width = 1200;
const observers = new Set<() => void>();

/** Lays the page out `next` px wide, as a panel opened beside it does. */
const resizeTo = (next: number) =>
  act(async () => {
    width = next;
    observers.forEach((measure) => measure());
  });

beforeAll(async () => {
  await setUpPlugins();
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => width);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      readonly #measure: () => void;

      constructor(measure: () => void) {
        this.#measure = measure;
      }

      observe() {
        observers.add(this.#measure);
      }

      unobserve() {
        observers.delete(this.#measure);
      }

      disconnect() {
        observers.delete(this.#measure);
      }
    },
  );
});

afterEach(unmount);

it('keeps what was typed when a record’s page goes from two columns to one and back', async () => {
  const container = await render('/sales/invoices/i1');

  const field = (label: string) =>
    container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);

  await vi.waitFor(() => expect(tabNames(container)).toEqual(['Summary', 'Notes']));

  const typed = {
    'Renamed to': 'March invoice',
    'Why it is refunded': 'Broken in transit',
    Number: '42',
  };

  for (const [label, text] of Object.entries(typed)) {
    const input = field(label);

    if (!input) throw new Error(`no ${label}`);

    input.value = text;
  }

  await resizeTo(600);
  await vi.waitFor(() => expect(tabNames(container)).toContain('Detail'));

  for (const [label, text] of Object.entries(typed)) expect(field(label)?.value).toBe(text);

  await resizeTo(1200);
  await vi.waitFor(() => expect(tabNames(container)).toEqual(['Summary', 'Notes']));

  for (const [label, text] of Object.entries(typed)) expect(field(label)?.value).toBe(text);
});

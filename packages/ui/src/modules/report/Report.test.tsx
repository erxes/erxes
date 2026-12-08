// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { Toaster } from '../../components/toaster';
import { loaded, settle, setupPageRender } from '../../lib/render-page';
import { ReportPageContainer, ReportTable } from './Report';

const render = setupPageRender();

afterEach(() => {
  vi.restoreAllMocks();
});

/** The report page at an address, once its code (which loads on first use) is in. */
const page = async (props: Omit<ComponentProps<typeof ReportPageContainer>, 'children'> = {}) => {
  render(
    <>
      <Toaster />
      <ReportPageContainer {...props}>
        <ReportTable>
          <ReportTable.Body>
            <ReportTable.Row>
              <ReportTable.Cell>Cash</ReportTable.Cell>
            </ReportTable.Row>
          </ReportTable.Body>
        </ReportTable>
      </ReportPageContainer>
    </>,
  );
  await loaded(() => size() !== undefined);
  await settle();
};

const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (item) => item.getAttribute('aria-label') === name || item.textContent === name,
  );

const size = () =>
  document.querySelector<HTMLInputElement>('input[aria-label="Print size"]')?.value;

describe('ReportPageContainer', () => {
  it('zooms the sheet in steps of 10%, between 60% and 160%', async () => {
    await page();

    expect(size()).toBe('100');

    for (let step = 0; step < 8; step += 1) act(() => button('Larger')?.click());
    expect(size()).toBe('160');

    for (let step = 0; step < 12; step += 1) act(() => button('Smaller')?.click());
    expect(size()).toBe('60');
  });

  it('closes its tab on Close', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);

    await page();
    act(() => button('Close')?.click());

    expect(close).toHaveBeenCalled();
  });

  it('goes back on Close when the browser keeps the tab open', async () => {
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(2);
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);

    await page();
    act(() => button('Close')?.click());

    expect(back).toHaveBeenCalled();
  });

  it('opens the app on Close when the tab has nothing to go back to', async () => {
    vi.spyOn(window, 'close').mockImplementation(() => undefined);
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(1);
    window.history.replaceState(null, '', '/accounting/print/journal?from=2026-01-01');
    const assign = vi.spyOn(window.location, 'assign').mockImplementation(() => undefined);

    await page();
    act(() => button('Close')?.click());

    expect(assign).toHaveBeenCalledWith('/accounting');
  });

  it('prints a landscape report on landscape paper', async () => {
    await page({ orientation: 'landscape' });

    expect(document.querySelector('.print-landscape')).not.toBeNull();
  });

  it('names its table and cells by data-slot, so a report reads back its figures', async () => {
    await page();

    const table = document.querySelector('table[data-slot="table"]');

    expect(
      [...(table?.querySelectorAll('[data-slot="table-cell"]') ?? [])].map(
        (cell) => cell.textContent,
      ),
    ).toEqual(['Cash']);
    expect(
      table?.querySelector('[data-slot="table-body"] > [data-slot="table-row"]'),
    ).not.toBeNull();
  });

  it('offers Excel only with an export', async () => {
    const onExport = vi.fn<() => Promise<void>>(async () => undefined);

    await page();
    expect(button('Export to excel')).toBeUndefined();

    document.body.innerHTML = '';
    await page({ onExport });
    act(() => button('Export to excel')?.click());
    expect(onExport).toHaveBeenCalled();
    expect(button('Export to excel')?.disabled).toBe(true);
    await settle();
    expect(button('Export to excel')?.disabled).toBe(false);
  });

  it('says why an export failed', async () => {
    await page({ onExport: () => Promise.reject(new Error('The server is down')) });
    act(() => button('Export to excel')?.click());
    await loaded(() => document.body.textContent?.includes('The server is down') ?? false);

    expect(document.body.textContent).toContain('Not exported');
    expect(document.body.textContent).toContain('The server is down');
    expect(button('Export to excel')?.disabled).toBe(false);
  });
});

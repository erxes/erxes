// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { loaded, settle, setupPageRender } from '../../lib/render-page';
import { ReportPageContainer, ReportTable } from './Report';

const render = setupPageRender();

/** The report page at an address, once its code (which loads on first use) is in. */
const page = async (props: Omit<ComponentProps<typeof ReportPageContainer>, 'children'> = {}) => {
  render(
    <ReportPageContainer {...props}>
      <ReportTable>
        <ReportTable.Body>
          <ReportTable.Row>
            <ReportTable.Cell>Cash</ReportTable.Cell>
          </ReportTable.Row>
        </ReportTable.Body>
      </ReportTable>
    </ReportPageContainer>,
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
});

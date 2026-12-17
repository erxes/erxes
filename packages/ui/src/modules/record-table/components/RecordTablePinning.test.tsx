// @vitest-environment happy-dom
import { Provider as JotaiProvider, createStore } from 'jotai';
import { act } from 'react';
import { describe, expect, it } from 'vite-plus/test';
import { actUntil, setupDomRender } from '../../../lib/render-in-dom';
import { onScreenWidth } from '../../../lib/__tests__/screen-width';
import { RecordTable } from './RecordTable';
import type { RecordTableColumnDef } from './RecordTableProvider';

const render = setupDomRender();

interface Item {
  id: string;
  name: string;
  email: string;
}

const columns: RecordTableColumnDef<Item>[] = [
  { id: 'name', cell: ({ row }) => row.original.name },
  { id: 'email', cell: ({ row }) => row.original.email },
];

const ITEMS: Item[] = [{ id: 'r1', name: 'Ann', email: 'ann@example.com' }];

/** The columns the table pins at its start, as it lays them out now. */
const Pinned = () => (
  <output data-pinned="">
    {RecordTable.useRecordTableState((state) => state.columnPinning.start.join(','))}
  </output>
);

/** A list whose name column sticks, on a screen `width` pixels wide; what it pins. */
const pinnedOn = (width: number) => {
  const restore = onScreenWidth(width);

  render(
    <JotaiProvider store={createStore()}>
      <RecordTable.Provider
        columns={columns}
        data={ITEMS}
        stickyColumns={['name']}
        tableId="pinning-test"
      >
        <Pinned />
      </RecordTable.Provider>
    </JotaiProvider>,
  );

  restore();

  return document.querySelector('[data-pinned]')?.textContent;
};

describe('RecordTable pinned columns', () => {
  it("pins none on a phone, and keeps the member's pinning for wider screens", () => {
    expect(pinnedOn(375)).toBe('');
    document.body.innerHTML = '';
    expect(pinnedOn(1280)).toBe('name');
  });
});

/** The column selector opened on a screen `width` pixels wide: how many pin buttons it offers. */
const pinButtonsOn = async (width: number) => {
  const restore = onScreenWidth(width);

  try {
    render(
      <JotaiProvider store={createStore()}>
        <RecordTable.Provider columns={columns} data={ITEMS} tableId="pin-button-test">
          <RecordTable.ColumnSelector />
        </RecordTable.Provider>
      </JotaiProvider>,
    );

    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Columns"]')?.click());
    await actUntil(() => document.querySelector('#col-visibility-email') !== null);

    return document.querySelectorAll('button[aria-label="Pin column to left"]').length;
  } finally {
    restore();
  }
};

describe('RecordTable column selector', () => {
  it("offers no pinning on a phone, where it would change only wider screens' layout", async () => {
    expect(await pinButtonsOn(375)).toBe(0);
    document.body.innerHTML = '';
    expect(await pinButtonsOn(1280)).toBe(2);
  });
});

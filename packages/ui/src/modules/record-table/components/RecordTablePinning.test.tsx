// @vitest-environment happy-dom
import { Provider as JotaiProvider, createStore } from 'jotai';
import { describe, expect, it } from 'vite-plus/test';
import { setupDomRender } from '../../../lib/render-in-dom';
import { onScreenWidth } from '../../../lib/screen-width';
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

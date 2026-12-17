import { useEffect, useMemo, useState } from 'react';
import {
  functionalUpdate,
  type ColumnOrderState,
  type ColumnPinningState,
  type OnChangeFn,
} from '@tanstack/react-table';
import { isStructuralColumn } from '../utils/columnUtils';
import { fitKey, fitLayout, withStructuralFirst, type ColumnLayout } from '../utils/columnLayout';
import { useTablePreferences } from './useTablePreferences';
import { useMediaQuery } from 'erxes-ui/hooks/use-media-query';

/** A phone's screen, held upright. */
const PHONE = '(max-width: 767px)';

const UNPINNED: ColumnPinningState = { start: [], end: [] };

/** Whether record tables are on a phone, where they pin no columns. */
export const usePhoneTable = () => useMediaQuery(PHONE);

/**
 * Column order, pinning, sizing and visibility of a record table, restored from and saved to
 * the member's preferences for `tableId`. `stickyColumns` are pinned unless the member unpinned
 * them; a column that becomes sticky later is pinned once.
 */
export const useColumnLayout = ({
  columnIds,
  stickyColumns = [],
  tableId,
}: {
  columnIds: string[];
  stickyColumns: string[] | undefined;
  tableId: string | undefined;
}) => {
  const { prefs, savePrefs } = useTablePreferences(tableId);
  const [columnVisibility, setColumnVisibility] = useState(prefs.columnVisibility ?? {});
  const [columnSizing, setColumnSizing] = useState(prefs.columnSizing ?? {});
  const fit = { ids: columnIds, sticky: stickyColumns, followSticky: !prefs.columnPinning };

  const [layout, setLayout] = useState<ColumnLayout>(() =>
    fitLayout(
      {
        fittedTo: '',
        columnOrder: prefs.columnOrder ?? columnIds,
        columnPinning: prefs.columnPinning ?? { start: stickyColumns, end: [] },
        seen: prefs.columnOrder ?? columnIds,
        sticky: prefs.stickyColumns,
        pinningTouched: false,
      },
      fit,
    ),
  );

  // The columns or sticky columns changed: fit the layout during this render.
  if (layout.fittedTo !== fitKey(columnIds, stickyColumns)) {
    setLayout(fitLayout(layout, fit));
  }

  const { columnOrder, columnPinning, sticky } = layout;

  useEffect(() => {
    savePrefs({
      columnOrder,
      columnPinning,
      columnVisibility,
      columnSizing,
      stickyColumns: sticky,
    });
  }, [columnOrder, columnPinning, columnVisibility, columnSizing, sticky, savePrefs]);

  const structuralKey = columnIds.filter(isStructuralColumn).join(',');
  const phone = usePhoneTable();

  // On a phone the pinned columns would cover the screen and hide the rest under them, so the
  // table pins none there; the member's pinning stays saved for wider screens.
  const pinning = useMemo(() => {
    if (phone) return UNPINNED;

    const { start } = columnPinning;
    const pinned = withStructuralFirst(start, structuralKey ? structuralKey.split(',') : []);

    return pinned === start ? columnPinning : { ...columnPinning, start: pinned };
  }, [columnPinning, structuralKey, phone]);

  const setColumnOrder: OnChangeFn<ColumnOrderState> = (updater) =>
    setLayout((prev) => ({ ...prev, columnOrder: functionalUpdate(updater, prev.columnOrder) }));

  const onColumnPinningChange: OnChangeFn<ColumnPinningState> = (updater) =>
    setLayout((prev) => ({
      ...prev,
      pinningTouched: true,
      columnPinning: functionalUpdate(updater, prev.columnPinning),
    }));

  return {
    state: { columnOrder, columnSizing, columnVisibility, columnPinning: pinning },
    setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnPinningChange,
  };
};

import { IconForms, type Icon } from '@tabler/icons-react';
import { use, useId, useLayoutEffect, useState } from 'react';
import { Label } from '../../components/label';
import { cn } from '../../lib/utils';
import { RecordTableInlineCell } from '../record-table/components/RecordTableCellInline';
import { PanelLabel } from './PanelLabel';
import { PanelSectionContext } from './PanelSection';

/**
 * Whether the row waits behind its section's "Show empty fields": it was empty when the record
 * opened and still is. One emptied since stays where it was, so an edit can be put back.
 */
const useFolded = (empty: boolean) => {
  const section = use(PanelSectionContext);
  const [folded, setFolded] = useState(empty);
  const waits = folded && empty;
  const addEmpty = section?.addEmpty;

  if (folded && !empty) setFolded(false);

  useLayoutEffect(() => (waits ? addEmpty?.() : undefined), [waits, addEmpty]);

  return waits && section !== null && !section.showEmpty;
};

/**
 * A side panel row: icon and label, then the value as a table cell.
 * Click to edit; Enter saves and Escape cancels, as in the list. `cell={false}` keeps a value's
 * own layout, such as an avatar upload. An `empty` row waits behind its `PanelSection`'s
 * "Show empty fields", so a record leads with what it holds.
 */
export const PanelField = ({
  label,
  icon: Icon = IconForms,
  children,
  placeholder,
  htmlFor,
  cell = true,
  empty = false,
}: {
  label: React.ReactNode;
  icon?: Icon;
  placeholder?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
  // The value is a record table cell; off for values with their own layout (e.g. an avatar upload).
  cell?: boolean;
  /** The record has no value here. Leave it off a field that must be seen, such as a required one. */
  empty?: boolean;
}) => {
  const labelId = useId();

  if (useFolded(empty)) return null;

  return (
    <div className="grid grid-cols-field items-center gap-x-2 min-h-9">
      <Label id={labelId} htmlFor={htmlFor} variant="muted" className="flex min-w-0 items-center">
        {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
        <PanelLabel>{label}</PanelLabel>
      </Label>
      {/* Switches and smaller inline controls (`data-panel-inline`, e.g. record links) keep their
        own height. */}
      <div
        data-record-links
        className={cn(
          'relative min-w-0 text-sm',
          cell &&
            '[&_button:not([role=switch],[data-panel-inline])]:h-8 [&_button:not([role=switch])]:text-sm [&_input]:text-sm',
        )}
      >
        {/* The value's trigger is named by the label, then its value ("Position Analyst"). */}
        <RecordTableInlineCell.LabelledBy value={labelId}>
          {children}
        </RecordTableInlineCell.LabelledBy>
        {placeholder && (
          <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {placeholder}
          </span>
        )}
      </div>
    </div>
  );
};

/** A table cell trigger with the side panel's rounded hover. */
export const PanelFieldTrigger = (
  props: React.ComponentProps<typeof RecordTableInlineCell.Trigger>,
) => <RecordTableInlineCell.Trigger variant="field" {...props} />;

import { IconChevronDown, IconPlus } from '@tabler/icons-react';
import { type ReactNode, use, useId } from 'react';
import { Button } from '../../components/button';
import { Combobox } from '../../components/combobox';
import { FieldControlContext, useFieldButtonState } from '../../components/field-control';
import { Popover } from '../../components/popover';
import { Spinner } from '../../components/spinner';
import { cn } from '../../lib/utils';
import { PopoverScoped } from '../hotkey/components/PopoverScoped';

/**
 * A panel row that holds a linked record: its name opens it, and the rest of the row, up to the
 * arrow at its end, picks another. With none linked the whole row is "+ Add …".
 */
export const LinkedRow = ({
  link,
  moreCount = 0,
  addLabel,
  changeLabel,
  emptyLabel,
  picker,
  scope,
  open,
  onOpenChange,
  disabled = false,
}: {
  /** The first linked record's chip; null when none is. */
  link: ReactNode;
  /** How many more are linked: "+2" by the arrow. */
  moreCount?: number;
  addLabel: string;
  /** Names the rest of the row for screen readers once a record is linked. */
  changeLabel: string;
  /** What a row that can't change says while none is linked. */
  emptyLabel: string;
  /** What picks another; null when the row can't change. */
  picker: ReactNode;
  scope?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Shows a spinner while a pick saves. */
  disabled?: boolean;
}) => {
  const id = useId();
  const field = use(FieldControlContext);
  const fieldState = useFieldButtonState();
  const label = field?.control['aria-labelledby'];

  return (
    // In a form it is a box like the inputs around it.
    <div
      className={cn('flex min-h-9 min-w-0 items-center', field && 'rounded border border-input')}
    >
      {link && <div className="ml-1 flex min-w-0 overflow-hidden py-0.5">{link}</div>}
      {!link && !picker && <span className="px-2 text-sm text-muted-foreground">{emptyLabel}</span>}
      {picker && (
        <PopoverScoped scope={scope} open={open} onOpenChange={onOpenChange}>
          <Popover.Trigger
            render={
              <Button
                variant="ghost"
                tone="muted"
                data-panel-inline=""
                disabled={disabled}
                id={id}
                aria-label={link ? changeLabel : addLabel}
                // In a form the row's label comes first: "Referred by, Add customer".
                aria-labelledby={label && `${label} ${id}`}
                {...fieldState}
                className={cn(
                  'h-8 min-w-8 flex-1 px-2 font-normal',
                  link ? 'justify-end' : 'justify-start',
                )}
              />
            }
          >
            {!link && <IconPlus aria-hidden="true" />}
            {!link && <span className="truncate">{addLabel}</span>}
            {moreCount > 0 && <span>+{moreCount}</span>}
            {disabled ? (
              <Spinner size="sm" />
            ) : (
              link && <IconChevronDown className="opacity-50" aria-hidden="true" />
            )}
          </Popover.Trigger>
          <Combobox.Content align="end" aria-label={link ? changeLabel : addLabel}>
            {picker}
          </Combobox.Content>
        </PopoverScoped>
      )}
    </div>
  );
};

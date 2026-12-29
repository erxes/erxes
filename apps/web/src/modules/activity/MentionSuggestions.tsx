import { cn } from 'erxes-ui';

const PLACEMENT = {
  below: 'top-full left-2 mt-1 w-64',
  above: 'bottom-full inset-x-0 mb-2',
};

export const MentionSuggestions = <T,>({
  id,
  label,
  items,
  keyOf,
  highlight,
  placement = 'below',
  onPick,
  onHighlight,
  children,
}: {
  id?: string;
  label?: string;
  items: T[];
  keyOf: (item: T) => string;
  highlight: number;
  placement?: keyof typeof PLACEMENT;
  onPick: (item: T) => void;
  onHighlight?: (index: number) => void;
  children: (item: T) => React.ReactNode;
}) => (
  <div
    id={id}
    className={cn(
      'absolute z-20 max-h-72 overflow-y-auto rounded-md border bg-popover p-1 shadow-md',
      PLACEMENT[placement],
    )}
    role="listbox"
    aria-label={label}
    tabIndex={-1}
  >
    {items.map((item, index) => (
      <div
        key={keyOf(item)}
        id={id ? `${id}-${index}` : undefined}
        role="option"
        tabIndex={-1}
        aria-selected={index === highlight}
        className={cn(
          'flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm',
          index === highlight && 'bg-accent',
        )}
        // Mouse down, not click: the textarea keeps focus (and the caret) while picking.
        onMouseDown={(event) => {
          event.preventDefault();
          onPick(item);
        }}
        onMouseEnter={() => onHighlight?.(index)}
      >
        {children(item)}
      </div>
    ))}
  </div>
);

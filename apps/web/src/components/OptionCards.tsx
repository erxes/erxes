import { IconCheck } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { type ComponentType, type KeyboardEvent, useRef } from 'react';

type Icon = ComponentType<{ className?: string }>;

export type OptionCard<K extends string> = {
  key: K;
  label: string;
  hint?: string;
  icon?: Icon;
};

const ARROWS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

const CARD =
  'group flex w-full gap-3 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-accent data-on:border-primary data-on:ring-1 data-on:ring-primary';

const CHIP =
  'rounded-full border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent data-on:border-primary data-on:bg-primary/10 data-on:text-primary-text';

export const OptionCards = <K extends string>({
  label,
  options,
  selected,
  multiple = false,
  compact = false,
  disabled = false,
  arrowsPick = true,
  onPick,
}: {
  label: string;
  options: OptionCard<K>[];
  selected: readonly K[];
  multiple?: boolean;
  compact?: boolean;
  disabled?: boolean;
  arrowsPick?: boolean;
  onPick: (key: K) => void;
}) => {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const current = Math.max(
    0,
    options.findIndex((option) => selected.includes(option.key)),
  );

  const onArrow = (index: number) => (event: KeyboardEvent) => {
    const step = ARROWS[event.key];
    const next = step === undefined ? undefined : (index + step + options.length) % options.length;
    const option = next === undefined ? undefined : options[next];

    if (next === undefined || !option) return;

    event.preventDefault();

    if (arrowsPick) onPick(option.key);

    buttons.current[next]?.focus();
  };

  return (
    <div
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={label}
      className={compact ? 'flex flex-wrap gap-2' : 'grid w-full grid-cols-1 gap-2 @sm:grid-cols-2'}
    >
      {options.map(({ key, label: name, hint, icon: OptionIcon }, index) => {
        const on = selected.includes(key);

        return (
          <button
            key={key}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role={multiple ? 'checkbox' : 'radio'}
            aria-checked={on}
            tabIndex={multiple || index === current ? 0 : -1}
            data-on={on || undefined}
            disabled={disabled}
            onClick={() => onPick(key)}
            onKeyDown={multiple ? undefined : onArrow(index)}
            className={compact ? CHIP : cn(CARD, hint ? 'items-start' : 'items-center')}
          >
            <CardFace
              name={name}
              hint={hint}
              icon={OptionIcon}
              compact={compact}
              multiple={multiple}
            />
          </button>
        );
      })}
    </div>
  );
};

const CardFace = ({
  name,
  hint,
  icon: OptionIcon,
  compact,
  multiple,
}: {
  name: string;
  hint: string | undefined;
  icon: Icon | undefined;
  compact: boolean;
  multiple: boolean;
}) => (
  <>
    {OptionIcon && (
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-text">
        <OptionIcon className="size-4" />
      </span>
    )}
    {compact ? (
      name
    ) : (
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-medium">{name}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </span>
    )}
    {!compact && multiple && (
      <span className="flex size-4 shrink-0 items-center justify-center rounded border text-transparent group-data-on:border-primary group-data-on:bg-primary group-data-on:text-primary-foreground">
        <IconCheck className="size-3" stroke={3} />
      </span>
    )}
  </>
);

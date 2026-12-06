import { IconCheck, type Icon } from '@tabler/icons-react';

export type OptionCard<K extends string> = {
  key: K;
  label: string;
  hint?: string;
  icon?: Icon;
};

export const OptionCards = <K extends string>({
  label,
  options,
  selected,
  multiple = false,
  compact = false,
  onPick,
}: {
  label: string;
  options: OptionCard<K>[];
  selected: readonly K[];
  multiple?: boolean;
  compact?: boolean;
  onPick: (key: K) => void;
}) => (
  <div
    role={multiple ? 'group' : 'radiogroup'}
    aria-label={label}
    className={compact ? 'flex flex-wrap gap-2' : 'grid w-full grid-cols-1 gap-2 sm:grid-cols-2'}
  >
    {options.map(({ key, label: name, hint, icon: OptionIcon }) => {
      const on = selected.includes(key);

      return (
        <button
          key={key}
          type="button"
          role={multiple ? 'checkbox' : 'radio'}
          aria-checked={on}
          data-on={on || undefined}
          onClick={() => onPick(key)}
          className={
            compact
              ? 'rounded-full border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent data-on:border-primary data-on:bg-primary/10 data-on:text-primary-text'
              : 'group flex w-full items-start gap-3 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-accent data-on:border-primary data-on:ring-1 data-on:ring-primary'
          }
        >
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
        </button>
      );
    })}
  </div>
);

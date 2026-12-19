import { IconCheck } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { type ComponentType, type KeyboardEvent, type ReactNode, useRef } from 'react';

type Icon = ComponentType<{ className?: string }>;

export type OptionCard<K extends string> = {
  key: K;
  label: string;
  hint?: string;
  icon?: Icon;
  lang?: string;
};

type Look = 'card' | 'chip' | 'row' | 'tile';

interface FaceProps {
  name: string;
  hint: string | undefined;
  icon: Icon | undefined;
  multiple: boolean;
}

const ARROWS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

const TILES_A_ROW = 4;

const CardText = ({
  name,
  hint,
  className,
}: Pick<FaceProps, 'name' | 'hint'> & { className?: string }) => (
  <span className={cn('flex min-w-0 flex-1 flex-col', className)}>
    <span className="text-sm font-medium">{name}</span>
    {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
  </span>
);

/** A box where several can be picked, a circle where one can. */
const Tick = ({ round = false }: { round?: boolean }) => (
  <span
    className={cn(
      'flex size-4 shrink-0 items-center justify-center border text-transparent group-data-on:border-primary group-data-on:bg-primary group-data-on:text-primary-foreground',
      round ? 'rounded-full' : 'rounded',
    )}
  >
    <IconCheck className="size-3" stroke={3} />
  </span>
);

const CardFace = ({ name, hint, icon: OptionIcon, multiple }: FaceProps) => (
  <>
    {OptionIcon && (
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-text">
        <OptionIcon className="size-4" />
      </span>
    )}
    <CardText name={name} hint={hint} />
    {multiple && <Tick />}
  </>
);

const ChipFace = ({ name, icon: OptionIcon, multiple }: FaceProps) => (
  <>
    <Tick round={!multiple} />
    {OptionIcon && <OptionIcon className="size-4" />}
    {name}
  </>
);

const RowFace = ({ name, hint, icon: OptionIcon }: FaceProps) => (
  <>
    {OptionIcon && (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors group-data-on:bg-primary/15 group-data-on:text-primary-text">
        <OptionIcon className="size-5" />
      </span>
    )}
    <CardText name={name} hint={hint} className="gap-1" />
    <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-transparent transition-colors dark:border-muted-foreground/40 group-data-on:border-primary group-data-on:bg-primary group-data-on:text-primary-foreground">
      <IconCheck className="size-3" stroke={3} />
    </span>
  </>
);

const TileFace = ({ name, icon: OptionIcon }: FaceProps) => (
  <>
    {OptionIcon && (
      <OptionIcon className="size-7 shrink-0 text-muted-foreground transition-colors group-data-on:text-primary-text" />
    )}
    <span className="max-w-full text-sm leading-snug font-medium text-balance group-data-on:text-primary-text">
      {name}
    </span>
  </>
);

const LOOKS: Record<
  Look,
  { group: string; option: string; Face: (props: FaceProps) => ReactNode }
> = {
  card: {
    group: 'grid w-full grid-cols-1 gap-2 @sm:grid-cols-2',
    option:
      'flex w-full gap-3 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-accent data-on:border-primary data-on:ring-1 data-on:ring-primary',
    Face: CardFace,
  },
  chip: {
    group: 'flex flex-wrap gap-2',
    option:
      'inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-sm transition-colors hover:bg-accent data-on:border-primary data-on:bg-primary/10 data-on:text-primary-text',
    Face: ChipFace,
  },
  row: {
    group: 'grid w-full grid-cols-1 gap-3 @sm:grid-cols-2',
    option:
      'flex w-full items-center gap-2.5 rounded-2xl border bg-background p-3.5 text-left transition-colors hover:border-primary-text/50 hover:bg-accent/50 data-on:border-primary-text data-on:bg-primary/6',
    Face: RowFace,
  },
  tile: {
    group: 'mx-auto flex w-full flex-wrap justify-center gap-3',
    option:
      'flex min-h-28 w-tile-half flex-col items-center justify-center gap-2.5 rounded-2xl border bg-background px-3 py-4 text-center transition-all hover:border-primary-text/50 hover:bg-accent/50 data-on:border-primary-text data-on:bg-primary/6 data-on:shadow-sm sm:min-h-32 sm:w-36',
    Face: TileFace,
  },
};

export const OptionCards = <K extends string>({
  label,
  options,
  selected,
  look = 'card',
  multiple = false,
  disabled = false,
  arrowsPick = true,
  onPick,
  onConfirm,
}: {
  label: string;
  options: OptionCard<K>[];
  selected: readonly K[];
  look?: Look;
  multiple?: boolean;
  disabled?: boolean;
  arrowsPick?: boolean;
  onPick: (key: K) => void;
  onConfirm?: () => void;
}) => {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const { group, option: optionClass, Face } = LOOKS[look];

  const current = Math.max(
    0,
    options.findIndex((option) => selected.includes(option.key)),
  );

  const onKey = (index: number, on: boolean) => (event: KeyboardEvent) => {
    if (event.key === 'Enter' && on && onConfirm && !event.repeat) {
      event.preventDefault();
      onConfirm();

      return;
    }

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
      className={cn(group, look === 'tile' && options.length % TILES_A_ROW === 1 && 'max-w-lg')}
    >
      {options.map(({ key, label: name, hint, icon, lang }, index) => {
        const on = selected.includes(key);

        return (
          <button
            key={key}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            lang={lang}
            role={multiple ? 'checkbox' : 'radio'}
            aria-checked={on}
            tabIndex={multiple || index === current ? 0 : -1}
            data-on={on || undefined}
            disabled={disabled}
            onClick={() => onPick(key)}
            onKeyDown={multiple ? undefined : onKey(index, on)}
            className={cn(
              'group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              optionClass,
              look === 'card' && (hint ? 'items-start' : 'items-center'),
            )}
          >
            <Face name={name} hint={hint} icon={icon} multiple={multiple} />
          </button>
        );
      })}
    </div>
  );
};

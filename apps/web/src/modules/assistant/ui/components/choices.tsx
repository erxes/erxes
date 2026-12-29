import { ChoicePickerApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { type Icon, IconCheck } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useId } from 'react';
import { useUiHost } from '../host';
import { useAskInput } from './ask';
import { numbered } from './children';
import { Field, Problems } from './field';
import { optionIcon } from './optionIcons';
import { useOther } from './other';
import { listOf, optionalText, textOf } from './values';

interface Choice {
  label: string;
  value: string;
}

interface CardChoice extends Choice {
  hint?: string;
  icon?: Icon;
}

const toggleValue = (picked: string[], value: string, multiple: boolean) =>
  multiple
    ? picked.includes(value)
      ? picked.filter((current) => current !== value)
      : [...picked, value]
    : [value];

const Rows = ({
  options,
  picked,
  multiple,
  disabled,
  onPick,
}: {
  options: readonly Choice[];
  picked: string[];
  multiple: boolean;
  disabled: boolean;
  onPick: (values: string[]) => void;
}) => (
  <div role={multiple ? 'group' : 'radiogroup'} className="flex flex-col gap-1">
    {numbered(options).map(({ item: option }) => {
      const selected = picked.includes(option.value);

      return (
        <button
          key={option.value}
          type="button"
          role={multiple ? 'checkbox' : 'radio'}
          aria-checked={selected}
          disabled={disabled}
          data-selected={selected || undefined}
          className="a2-choice-row"
          onClick={() => onPick(toggleValue(picked, option.value, multiple))}
        >
          <span
            aria-hidden
            className={cn(
              'grid size-4.5 shrink-0 place-items-center border transition-colors',
              multiple ? 'rounded-md' : 'rounded-full',
              selected
                ? 'border-(--a2-accent) bg-(--a2-accent) text-(--a2-accent-on)'
                : 'border-(--a2-border-strong) bg-(--a2-surface-sunk)',
            )}
          >
            {selected &&
              (multiple ? (
                <IconCheck className="size-3" stroke={3} />
              ) : (
                <span className="size-1.5 rounded-full bg-(--a2-accent-on)" />
              ))}
          </span>
          <span className="min-w-0 text-sm font-medium text-(--a2-ink)">{option.label}</span>
        </button>
      );
    })}
  </div>
);

const Chips = ({
  label,
  options,
  picked,
  multiple,
  disabled,
  onPick,
}: {
  label: string;
  options: readonly CardChoice[];
  picked: string[];
  multiple: boolean;
  disabled: boolean;
  onPick: (values: string[]) => void;
}) => (
  <div
    role={multiple ? 'group' : 'radiogroup'}
    aria-label={label || undefined}
    className="flex flex-wrap gap-2"
  >
    {options.map((option) => {
      const selected = picked.includes(option.value);
      const Glyph = option.icon;

      return (
        <button
          key={option.value}
          type="button"
          role={multiple ? 'checkbox' : 'radio'}
          aria-checked={selected}
          disabled={disabled}
          data-selected={selected || undefined}
          className="a2-choice-chip"
          onClick={() => onPick(toggleValue(picked, option.value, multiple))}
        >
          {Glyph && <Glyph aria-hidden className="size-3.5 shrink-0 opacity-80" />}
          <span>{option.label}</span>
          {selected && <IconCheck aria-hidden className="size-3.5 shrink-0" stroke={2.5} />}
        </button>
      );
    })}
  </div>
);

const Cards = ({
  label,
  options,
  picked,
  multiple,
  disabled,
  onPick,
}: {
  label: string;
  options: readonly CardChoice[];
  picked: string[];
  multiple: boolean;
  disabled: boolean;
  onPick: (values: string[]) => void;
}) => (
  <div className="@container">
    <div
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={label || undefined}
      className="grid gap-2.5 @sm:grid-cols-2"
    >
      {options.map((option) => {
        const selected = picked.includes(option.value);
        const Glyph = option.icon;

        return (
          <button
            key={option.value}
            type="button"
            role={multiple ? 'checkbox' : 'radio'}
            aria-checked={selected}
            disabled={disabled}
            data-selected={selected || undefined}
            className="a2-choice-card"
            onClick={() => onPick(toggleValue(picked, option.value, multiple))}
          >
            {Glyph && (
              <span
                aria-hidden
                className={cn(
                  'grid size-9 shrink-0 place-items-center rounded-xl border transition-colors',
                  selected
                    ? 'border-(--a2-accent) bg-(--a2-accent-soft) text-(--a2-accent-ink)'
                    : 'border-(--a2-border) bg-(--a2-surface-sunk) text-(--a2-ink-muted)',
                )}
              >
                <Glyph className="size-4.5" stroke={1.8} />
              </span>
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm leading-snug font-semibold text-(--a2-ink)">
                {option.label}
              </span>
              {option.hint && (
                <span className="text-xs leading-relaxed text-(--a2-ink-muted)">{option.hint}</span>
              )}
            </span>
            <span
              aria-hidden
              className={cn(
                'mt-0.5 grid size-4.5 shrink-0 place-items-center border transition-colors',
                multiple ? 'rounded-md' : 'rounded-full',
                selected
                  ? 'border-(--a2-accent) bg-(--a2-accent) text-(--a2-accent-on)'
                  : 'border-(--a2-border-strong) bg-transparent',
              )}
            >
              {selected && <IconCheck className="size-3" stroke={3} />}
            </span>
          </button>
        );
      })}
    </div>
  </div>
);

export const ChoicePicker = createComponentImplementation(ChoicePickerApi, ({ props }) => {
  const id = useId();
  const host = useUiHost();
  const multiple = props.variant !== 'mutuallyExclusive';
  const ask = useAskInput(!multiple);
  const label = optionalText(props.label);

  const given: CardChoice[] = props.options.map((option) => ({
    label: textOf(option.label),
    value: option.value,
    hint: option.hint,
    icon: optionIcon(option.icon),
  }));

  const other = useOther({
    enabled: props.other === true,
    options: given,
    picked: listOf(props.value),
    multiple,
    oneTap: ask.oneTap,
    disabled: !host.live,
    setValue: props.setValue,
    submit: ask.submit,
  });

  const options = other ? [...given, other.option] : given;

  const shared = {
    options,
    picked: other ? other.picked : listOf(props.value),
    multiple,
    disabled: !host.live,
    onPick: (values: string[]) => {
      if (other?.pick(values)) return;

      if (!other) props.setValue(values);

      const [value] = values;

      if (ask.oneTap && value !== undefined) {
        ask.submit?.(options.find((option) => option.value === value)?.label ?? value);
      }
    },
  };

  const style = host.stage ? 'cards' : (props.displayStyle ?? 'checkbox');
  const resolved = ask.oneTap && style === 'checkbox' ? 'cards' : style;

  return (
    <Field label={label} weight={props.weight}>
      {resolved === 'cards' ? (
        <Cards label={label ?? ''} {...shared} />
      ) : resolved === 'chips' ? (
        <Chips label={label ?? ''} {...shared} />
      ) : (
        <Rows {...shared} />
      )}
      {other?.field}
      <Problems id={`${id}-problems`} messages={props.validationErrors} />
    </Field>
  );
});

import { ChoicePickerApi } from '@erxes/assistant-catalog';
import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import type { Icon } from '@tabler/icons-react';
import { Checkbox, Label, RadioGroup, ToggleGroup } from 'erxes-ui';
import { useId } from 'react';
import { OptionCards } from '~/components/OptionCards';
import { useUiHost } from '../host';
import { useAskInput } from './ask';
import { numbered } from './children';
import { Field, Problems } from './field';
import { OPTION_ICON } from './optionIcons';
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

const Chips = ({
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
  <ToggleGroup
    variant="outline"
    className="flex-wrap justify-start self-start"
    multiple={multiple}
    value={picked}
    disabled={disabled}
    onValueChange={(values) => onPick(values)}
  >
    {options.map((option) => (
      <ToggleGroup.Item key={option.value} value={option.value}>
        {option.label}
      </ToggleGroup.Item>
    ))}
  </ToggleGroup>
);

const Checks = ({
  id,
  options,
  picked,
  disabled,
  onPick,
}: {
  id: string;
  options: readonly Choice[];
  picked: string[];
  disabled: boolean;
  onPick: (values: string[]) => void;
}) => (
  <div className="flex flex-col gap-1.5">
    {numbered(options).map(({ item: option, at }) => (
      <div key={option.value} className="flex items-center gap-2">
        <Checkbox
          id={`${id}-${at}`}
          checked={picked.includes(option.value)}
          disabled={disabled}
          onCheckedChange={(checked) =>
            onPick(
              checked
                ? [...picked, option.value]
                : picked.filter((value) => value !== option.value),
            )
          }
        />
        <Label htmlFor={`${id}-${at}`} variant="plain">
          {option.label}
        </Label>
      </div>
    ))}
  </div>
);

const Radios = ({
  id,
  options,
  picked,
  disabled,
  onPick,
}: {
  id: string;
  options: readonly Choice[];
  picked: string[];
  disabled: boolean;
  onPick: (values: string[]) => void;
}) => (
  <RadioGroup
    value={picked[0] ?? ''}
    disabled={disabled}
    onValueChange={(value) => onPick([value])}
  >
    {numbered(options).map(({ item: option, at }) => (
      <div key={option.value} className="flex items-center gap-2">
        <RadioGroup.Item id={`${id}-${at}`} value={option.value} />
        <Label htmlFor={`${id}-${at}`} variant="plain">
          {option.label}
        </Label>
      </div>
    ))}
  </RadioGroup>
);

const Cards = ({
  label,
  options,
  picked,
  multiple,
  oneTap,
  disabled,
  onPick,
}: {
  label: string;
  options: readonly CardChoice[];
  picked: string[];
  multiple: boolean;
  oneTap: boolean;
  disabled: boolean;
  onPick: (values: string[]) => void;
}) => (
  <div className="@container">
    <OptionCards
      label={label}
      arrowsPick={!oneTap}
      options={options.map((option) => ({
        key: option.value,
        label: option.label,
        hint: option.hint,
        icon: option.icon,
      }))}
      selected={picked}
      multiple={multiple}
      disabled={disabled}
      onPick={(value) =>
        onPick(
          multiple
            ? picked.includes(value)
              ? picked.filter((current) => current !== value)
              : [...picked, value]
            : [value],
        )
      }
    />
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
    icon: option.icon && OPTION_ICON[option.icon],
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

  const control = multiple ? <Checks id={id} {...shared} /> : <Radios id={id} {...shared} />;

  const style = host.stage ? 'cards' : (props.displayStyle ?? 'checkbox');

  const drawn = {
    cards: <Cards label={label ?? ''} multiple={multiple} oneTap={ask.oneTap} {...shared} />,
    chips: <Chips multiple={multiple} {...shared} />,
    checkbox: control,
  }[ask.oneTap && style === 'checkbox' ? 'cards' : style];

  return (
    <Field label={label} weight={props.weight}>
      {drawn}
      {other?.field}
      <Problems id={`${id}-problems`} messages={props.validationErrors} />
    </Field>
  );
});

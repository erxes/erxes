import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import {
  ButtonApi,
  CheckBoxApi,
  DateTimeInputApi,
  MemberPickerApi,
  SliderApi,
  TextFieldApi,
} from '@erxes/assistant-catalog';
import { memberQueries } from '@erxes/core-contract/client';
import { IconCheck } from '@tabler/icons-react';
import { cn, LookupPicker, useMemberOptions } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiHost } from '../host';
import { useAskFooter, useAskGate, useAskInput, useAskSubmit } from './ask';
import { Weighted, weighted } from './children';
import { Field, Problems } from './field';
import { listOf, optionalText, pickedEntry, pickedRecord, textOf } from './values';

const BTN_VARIANTS = {
  primary: 'a2-btn-primary',
  default: 'a2-btn-default',
  borderless: 'a2-btn-borderless',
} as const;

export const Button = createComponentImplementation(ButtonApi, ({ props, buildChild }) => {
  const host = useUiHost();
  const footer = useAskFooter();
  const gate = useAskGate();

  const send = (label: string) => {
    if (footer === 'action' && gate.blocked) return gate.reveal?.();

    host.press(label);
    void props.action();
  };

  useAskSubmit(send);

  const variant = footer === 'skip' ? 'borderless' : (props.variant ?? 'default');
  const size = footer && host.stage ? 'a2-btn-lg' : footer === 'action' ? 'a2-btn-md' : 'a2-btn-sm';

  return (
    <Weighted weight={props.weight}>
      <button
        type="button"
        className={cn('a2-btn', BTN_VARIANTS[variant], size, !footer && 'self-start')}
        disabled={!host.live || props.isValid === false}
        onClick={(event) => send(event.currentTarget.textContent.trim())}
      >
        <span className="contents **:text-inherit">{buildChild(props.child)}</span>
      </button>
    </Weighted>
  );
});

export const TextField = createComponentImplementation(TextFieldApi, ({ props }) => {
  const id = useId();
  const ask = useAskInput(false, props.isValid === false);
  const host = useUiHost();
  const value = textOf(props.value);
  const number = props.variant === 'number';
  const [touched, setTouched] = useState(false);
  const shown = touched || ask.tried;

  const shared = {
    id,
    value,
    disabled: !host.live,
    placeholder: optionalText(props.placeholder),
    'aria-invalid': shown && props.isValid === false,
    'aria-describedby': `${id}-problems`,
    onBlur: () => setTouched(true),
  };

  return (
    <Field label={optionalText(props.label)} htmlFor={id} weight={props.weight}>
      {props.variant === 'longText' ? (
        <textarea
          {...shared}
          rows={3}
          className="a2-input min-h-22 resize-y"
          onChange={(event) => props.setValue(event.target.value)}
        />
      ) : (
        <input
          {...shared}
          type={number ? 'number' : 'text'}
          className={cn('a2-input', number && 'tabular-nums')}
          onChange={({ target }) =>
            props.setValue(number && target.value ? target.valueAsNumber : target.value)
          }
        />
      )}
      <Problems id={`${id}-problems`} messages={shown ? props.validationErrors : undefined} />
    </Field>
  );
});

export const CheckBox = createComponentImplementation(CheckBoxApi, ({ props }) => {
  const id = useId();
  useAskInput(false);
  const host = useUiHost();
  const checked = props.value === true;

  return (
    <label
      htmlFor={id}
      style={{ '--weight': props.weight }}
      data-selected={checked || undefined}
      className={cn(
        'a2-choice-row select-none',
        !host.live && 'pointer-events-none opacity-60',
        weighted(props.weight),
      )}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={!host.live}
        onChange={(event) => props.setValue(event.target.checked)}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          'grid size-4.5 shrink-0 place-items-center rounded-md border transition-colors',
          checked
            ? 'border-(--a2-accent) bg-(--a2-accent) text-(--a2-accent-on)'
            : 'border-(--a2-border-strong) bg-(--a2-surface-sunk)',
        )}
      >
        {checked && <IconCheck className="size-3" stroke={3} />}
      </span>
      <span className="min-w-0 text-sm font-medium text-(--a2-ink)">{textOf(props.label)}</span>
    </label>
  );
});

const dayOf = (value: string) => value.slice(0, 10);

const timeOf = (value: string) => (value.includes('T') ? value.slice(11, 16) : '');

export const DateTimeInput = createComponentImplementation(DateTimeInputApi, ({ props }) => {
  const id = useId();
  useAskInput(false);
  const host = useUiHost();
  const { t } = useTranslation('assistant');
  const value = textOf(props.value);
  const withDate = props.enableDate !== false;
  const withTime = props.enableTime === true;

  const setDay = (day: string) =>
    props.setValue(withTime && day ? `${day}T${timeOf(value) || '09:00'}` : day);

  return (
    <Field label={optionalText(props.label)} htmlFor={id} weight={props.weight}>
      <div className="flex flex-wrap gap-2">
        {withDate && (
          <input
            id={id}
            type="date"
            value={dayOf(value)}
            min={optionalText(props.min)?.slice(0, 10)}
            max={optionalText(props.max)?.slice(0, 10)}
            disabled={!host.live}
            className="a2-input a2-date-native min-w-42 flex-1 tabular-nums"
            onChange={(event) => setDay(event.target.value)}
          />
        )}
        {withTime && (
          <input
            id={withDate ? `${id}-time` : id}
            type="time"
            aria-label={t('ui.time', 'Time')}
            value={withDate ? timeOf(value) : value}
            disabled={!host.live || (withDate && !value)}
            className="a2-input a2-date-native min-w-32 tabular-nums"
            onChange={(event) =>
              props.setValue(
                withDate ? `${dayOf(value)}T${event.target.value}` : event.target.value,
              )
            }
          />
        )}
      </div>
      <Problems id={`${id}-problems`} messages={props.validationErrors} />
    </Field>
  );
});

export const Slider = createComponentImplementation(SliderApi, ({ props }) => {
  const id = useId();
  useAskInput(false, props.isValid === false);
  const host = useUiHost();
  const min = props.min ?? 0;
  const max = props.max ?? 100;
  const current = typeof props.value === 'number' ? props.value : min;
  const clamped = Math.min(max, Math.max(min, current));
  const step = props.steps && props.steps > 0 ? (max - min) / props.steps : 1;
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  const label = optionalText(props.label);

  return (
    <div
      style={{ '--weight': props.weight }}
      className={cn('flex min-w-0 flex-col gap-2', weighted(props.weight))}
    >
      <div className="flex items-center justify-between gap-2">
        {label ? (
          <label
            htmlFor={id}
            className="text-xs font-semibold tracking-wide text-(--a2-ink-muted) uppercase"
          >
            {label}
          </label>
        ) : (
          <span />
        )}
        <span className="rounded-full border border-(--a2-border) bg-(--a2-accent-soft) px-2.5 py-0.5 text-xs font-semibold text-(--a2-accent-ink) tabular-nums">
          {Number.isInteger(clamped) ? clamped : clamped.toFixed(1)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={!host.live}
        style={{ '--a2-pct': `${pct}%` }}
        className="a2-slider"
        onChange={(event) => props.setValue(event.target.valueAsNumber)}
      />
      <div className="flex justify-between text-2xs text-(--a2-ink-subtle) tabular-nums">
        <span>{min}</span>
        <span>{max}</span>
      </div>
      <Problems id={`${id}-problems`} messages={props.validationErrors} />
    </div>
  );
});

export const MemberPicker = createComponentImplementation(MemberPickerApi, ({ props }) => {
  const id = useId();
  useAskInput(false);
  const host = useUiHost();
  const { t } = useTranslation('assistant');

  const ids = listOf(props.value).flatMap((entry) => {
    const picked = pickedRecord(entry);

    return picked?.kind === 'member' ? [picked.id] : [];
  });

  const members = useMemberOptions(memberQueries, true, ids);

  const named = (memberId: string) =>
    pickedEntry(
      'member',
      memberId,
      members.options.find((option) => option.value === memberId)?.label,
    );

  return (
    <Field label={optionalText(props.label)}>
      <div className="a2-picker-shell">
        <LookupPicker
          multiple={props.multiple === true}
          lookup={members}
          value={ids}
          disabled={!host.live}
          placeholder={t('ui.member-placeholder', 'Choose a team member…')}
          onValueChange={(picked) => props.setValue(picked.map(named))}
        />
      </div>
      <Problems id={`${id}-problems`} messages={props.validationErrors} />
    </Field>
  );
});

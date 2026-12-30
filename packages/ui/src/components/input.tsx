import React from 'react';

import type { VariantProps } from 'class-variance-authority';
import { cva } from 'class-variance-authority';

import { cn } from 'erxes-ui/lib/utils';
import type { Except } from 'type-fest';
import type { ReactElementProps } from 'react-imask';
import { useValidationMessage } from '../hooks/use-validation-message';
import { useFieldControl } from './field-control';
import { MaskInput } from './on-demand';

/** The text of an input or textarea: its size and, for codes, a monospace face. */
export const fieldTextVariants = {
  default: '',
  sm: 'text-xs',
  code: 'font-mono text-xs',
  // A one-time code: spaced digits, centred.
  otp: 'font-mono tracking-widest text-center',
  // The name of the record the form edits.
  title: 'text-base font-medium',
  // A message: larger where its `@container` has the room, and on a phone, which zooms into less.
  prose: 'text-sm leading-6 max-sm:text-lg @md:text-lg',
};

export const inputVariants = cva(
  'flex h-7 w-full rounded-sm bg-background px-3 py-1 text-sm text-foreground shadow-xs transition placeholder:text-accent-foreground focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 focus-visible:shadow-focus aria-invalid:shadow-destructive aria-invalid:focus-visible:shadow-focus-destructive',
  {
    variants: {
      type: {
        file: 'file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground',
        search:
          '[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none',
        // The calendar icon sits at the end, as a picker's arrow does.
        date: '[&::-webkit-calendar-picker-indicator]:ml-auto',
        default: '',
        number:
          '[&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
      },
      variant: {
        default: '',
        secondary:
          'bg-muted shadow-none focus-visible:shadow-subtle aria-invalid:focus-visible:shadow-destructive',
        // A 1px border instead of the drop shadow, for dense forms; red while it has an error.
        bordered: 'border border-input shadow-none aria-invalid:border-destructive',
        // No border or corners: a cell in a grid that draws its own lines.
        flush: 'rounded-none shadow-none',
        // A value beside its label in a side panel row: no drop shadow, regular weight.
        field: 'shadow-none font-normal',
      },
      text: fieldTextVariants,
    },
    defaultVariants: {
      type: 'default',
      variant: 'default',
      text: 'default',
    },
  },
);

export type InputProps = React.InputHTMLAttributes<HTMLInputElement> &
  Except<VariantProps<typeof inputVariants>, 'type'>;

const PICKER_TYPES = new Set(['date', 'datetime-local', 'month', 'week', 'time']);

/** The `inputVariants` type an input's `type` takes. */
const inputLook = (type?: string) => {
  if (type === 'file' || type === 'search') return type;

  return type && PICKER_TYPES.has(type) ? 'date' : 'default';
};

/**
 * Opens a date or time input's picker on a click anywhere in it: Chrome opens it only from the
 * small icon at its end. A read-only field shows none.
 */
export const openNativePicker = (event: React.MouseEvent<HTMLInputElement>) => {
  const input = event.currentTarget;

  if (PICKER_TYPES.has(input.type) && !input.readOnly) input.showPicker();
};

const InputMain = ({
  ref,
  className,
  type,
  variant,
  text,
  onInvalid,
  onClick,
  ...props
}: InputProps & React.RefAttributes<HTMLInputElement>) => {
  const field = useFieldControl();
  const handleInvalid = useValidationMessage(onInvalid);

  return (
    <input
      {...field}
      onInvalid={handleInvalid}
      onClick={(event) => {
        openNativePicker(event);
        onClick?.(event);
      }}
      type={type}
      autoComplete="off"
      className={cn(
        inputVariants({
          type: inputLook(type),
          variant,
          text,
        }),
        className,
      )}
      ref={ref}
      {...props}
    />
  );
};

/**
 * A number with thousands separators; `onChange` gets the number, or '' when cleared. It keeps
 * `scale` decimal places, 2 unless given (an exchange rate takes more). `min` and `max` bound it
 * as 3.x's did: a key that would pass a bound is refused (`min={0}` refuses the minus sign), and
 * a value still outside them on blur is set to the nearest bound. `variant` is `Input`'s.
 */
const InputNumber = ({
  value,
  onChange,
  className,
  onInvalid,
  variant,
  scale = 2,
  ...props
}: Except<ReactElementProps<HTMLInputElement>, 'onChange'> &
  Pick<VariantProps<typeof inputVariants>, 'variant'> & {
    onChange?: (value?: number | '') => void;
    value?: number;
    scale?: number;
    /** The smallest value it takes. */
    min?: number;
    /** The largest value it takes. */
    max?: number;
  }) => {
  const field = useFieldControl();
  const handleInvalid = useValidationMessage(onInvalid);

  return (
    <MaskInput
      {...field}
      onInvalid={handleInvalid}
      mask={Number}
      scale={scale}
      onAccept={(accepted) => {
        onChange?.(accepted ? Number(accepted) : '');
      }}
      value={value === undefined ? '' : String(value)}
      autoComplete="off"
      radix="."
      thousandsSeparator={','}
      className={cn(inputVariants({ type: 'number', variant }), className)}
      unmask
      {...props}
    />
  );
};

/** A themed text input; `Input.Number` adds thousands separators. */
export const Input = Object.assign(InputMain, {
  Number: InputNumber,
});

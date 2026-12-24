import React from 'react';

import { cva, type VariantProps } from 'class-variance-authority';

import { useValidationMessage } from '../hooks/use-validation-message';
import { useFieldControl } from './field-control';
import { fieldTextVariants } from './input';
import { cn } from 'erxes-ui/lib/utils';

const textareaVariants = cva(
  'styled-scroll field-sizing-content flex max-h-72 min-h-20 w-full text-sm leading-5 text-foreground transition duration-150 placeholder:text-muted-foreground read-only:bg-muted/40 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'rounded-lg border border-input bg-background px-3 py-2.5 shadow-2xs hover:border-foreground/20 focus-visible:border-primary focus-visible:bg-background focus-visible:shadow-focus dark:bg-muted/25 dark:focus-visible:bg-background aria-invalid:border-destructive aria-invalid:shadow-none aria-invalid:focus-visible:shadow-focus-destructive',
        // Its border and ground show only under the pointer or in focus.
        flat: 'rounded-md border border-transparent bg-transparent px-3 py-2 shadow-none hover:bg-accent/40 focus-visible:border-primary/40 focus-visible:bg-background focus-visible:shadow-focus aria-invalid:border-destructive aria-invalid:focus-visible:shadow-focus-destructive',
        // No border, ground or focus ring: the box around it draws them.
        ghost:
          'rounded-none border-0 bg-transparent px-3 py-2 shadow-none read-only:bg-transparent focus-visible:shadow-none',
      },
      text: fieldTextVariants,
      // It grows with its text, so nobody has to drag it.
      resize: { none: 'resize-none', vertical: 'resize-y' },
      // `rows` is the height it starts from; a browser that sizes by content reads only `min-height`.
      fromRows: { true: 'min-h-(--textarea-rows)' },
      // One line, cut with an ellipsis, as a collapsed composer shows its hint.
      truncate: {
        true: 'field-sizing-fixed min-h-0 overflow-hidden text-ellipsis whitespace-nowrap',
      },
    },
    defaultVariants: { variant: 'default', text: 'default', resize: 'none' },
  },
);

/** The height of so many lines, with the padding and border around them. */
const heightOf = (rows: number) => `calc(${rows} * 1lh + 1.375rem)`;

/**
 * A themed multi-line text box that grows with its text. `rows` is the height it starts from;
 * `flat` and `ghost` drop the border.
 */
export const Textarea = ({
  ref,
  className,
  style,
  variant,
  text,
  resize,
  truncate,
  rows,
  onInvalid,
  ...props
}: React.ComponentProps<'textarea'> & Omit<VariantProps<typeof textareaVariants>, 'fromRows'>) => {
  const field = useFieldControl();
  const handleInvalid = useValidationMessage(onInvalid);
  const fromRows = rows !== undefined;

  return (
    <textarea
      {...field}
      onInvalid={handleInvalid}
      rows={rows}
      className={cn(textareaVariants({ variant, text, resize, fromRows, truncate }), className)}
      style={fromRows ? { '--textarea-rows': heightOf(rows), ...style } : style}
      ref={ref}
      {...props}
    />
  );
};

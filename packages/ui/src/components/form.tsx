import React from 'react';
import type { ControllerProps, FieldPath, FieldValues, FormProviderProps } from 'react-hook-form';
import { Controller, FormProvider, useFormContext, useFormState } from 'react-hook-form';

import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';

import { useFillableForm } from './form-fill';
import { FormSaveBar, FormSection } from './form-layout';
import { Label } from './label';
import { cn } from '../lib/utils';

type FormFieldContextValue<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> = {
  name: TName;
};

const FormFieldContext = React.createContext<FormFieldContextValue | null>(null);

const FormField = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
  ...props
}: ControllerProps<TFieldValues, TName>) => {
  const field = React.useMemo(() => ({ name: props.name }), [props.name]);

  return (
    <FormFieldContext.Provider value={field}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  );
};

const useFormField = () => {
  const fieldContext = React.useContext(FormFieldContext);
  const itemContext = React.useContext(FormItemContext);
  const { getFieldState } = useFormContext();
  // Subscribed here, so an error shows even when nothing above the field renders again.
  const formState = useFormState({ name: fieldContext?.name });
  const fallbackId = React.useId();

  // Outside a field the parts render without field state; outside an item, with their own id.
  const fieldState = fieldContext
    ? getFieldState(fieldContext.name, formState)
    : { error: undefined };

  const id = itemContext?.id ?? fallbackId;

  return {
    id,
    name: fieldContext?.name,
    formItemId: `${id}-form-item`,
    formDescriptionId: `${id}-form-item-description`,
    formMessageId: `${id}-form-item-message`,
    ...fieldState,
  };
};

type FormItemContextValue = {
  id: string;
};

const FormItemContext = React.createContext<FormItemContextValue | null>(null);

const formItemVariants = cva('', {
  variants: {
    orientation: {
      // The label, the control and its message stacked.
      vertical: 'space-y-1.5',
      // The label on one side and the control (a switch) on the other.
      horizontal: 'flex flex-row items-center justify-between',
      // A checkbox and its label after it, side by side.
      inline: 'flex flex-row items-center gap-2',
    },
  },
  defaultVariants: { orientation: 'vertical' },
});

const FormItem = ({
  ref,
  className,
  orientation,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof formItemVariants>) => {
  const id = React.useId();
  const item = React.useMemo(() => ({ id }), [id]);

  return (
    <FormItemContext.Provider value={item}>
      <div ref={ref} className={cn(formItemVariants({ orientation }), className)} {...props} />
    </FormItemContext.Provider>
  );
};

const FormLabel = ({
  className,
  children,
  required,
  ...props
}: React.ComponentProps<typeof Label> & {
  /** Marks the field as one the form can't be saved without. */
  required?: boolean;
}) => {
  const { error, formItemId } = useFormField();

  return (
    <Label
      className={cn(error && 'text-destructive-text', className)}
      htmlFor={formItemId}
      {...props}
    >
      {children}
      {required && (
        <span aria-hidden="true" className="text-destructive-text">
          {' *'}
        </span>
      )}
    </Label>
  );
};

/** Gives its one child the field's id and its description and error wiring. */
const FormControl = ({
  children,
  ...props
}: Omit<React.HTMLAttributes<HTMLElement>, 'children'> & { children: React.ReactElement }) => {
  const { error, name, formItemId, formDescriptionId, formMessageId } = useFormField();

  return useRender({
    render: children,
    props: {
      id: formItemId,
      'data-field': name,
      'aria-describedby': !error ? formDescriptionId : `${formDescriptionId} ${formMessageId}`,
      'aria-invalid': !!error,
      ...props,
    },
  });
};

const FormDescription = ({ ref, className, ...props }: React.ComponentProps<'p'>) => {
  const { formDescriptionId } = useFormField();

  return (
    <p
      ref={ref}
      id={formDescriptionId}
      className={cn('text-xs text-accent-foreground', className)}
      {...props}
    />
  );
};

const formMessageVariants = cva('text-xs', {
  variants: {
    variant: {
      default: '',
      // White on red, for a message laid over the rows below a cramped field.
      solid: 'bg-destructive px-2 py-1 text-destructive-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
});

const FormMessage = ({
  ref,
  className,
  children,
  variant,
  ...props
}: React.ComponentProps<'p'> & VariantProps<typeof formMessageVariants>) => {
  const { error, formMessageId } = useFormField();
  const body = error ? String(error?.message) : children;

  if (!body || body === 'undefined') {
    return null;
  }

  return (
    <p
      ref={ref}
      id={formMessageId}
      className={cn(error && 'text-destructive-text', formMessageVariants({ variant }), className)}
      {...props}
    >
      {body}
    </p>
  );
};

const FillableForm = () => {
  useFillableForm();

  return null;
};

const FormRoot = <TFieldValues extends FieldValues, TContext, TTransformedValues>({
  children,
  ...form
}: FormProviderProps<TFieldValues, TContext, TTransformedValues>) => (
  <FormProvider {...form}>
    <FillableForm />
    {children}
  </FormProvider>
);

/**
 * react-hook-form's provider with field, label, control and error parts.
 * A settings page lays out `Form.Item`s with `Form.Label` above and `Form.Message` below, in
 * `Form.Section` cards, and ends with `Form.SaveBar`.
 */
export const Form = Object.assign(FormRoot, {
  Control: FormControl,
  Description: FormDescription,
  Field: FormField,
  Item: FormItem,
  Label: FormLabel,
  Message: FormMessage,
  SaveBar: FormSaveBar,
  Section: FormSection,
  useField: useFormField,
});

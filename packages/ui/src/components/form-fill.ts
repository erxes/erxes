import { useEffect } from 'react';
import { type UseFormReturn, useFormContext } from 'react-hook-form';

const forms = new Set<UseFormReturn>();

/** Lets the assistant fill this form's fields: each `Form` registers itself while mounted. */
export const useFillableForm = () => {
  const form = useFormContext();

  useEffect(() => {
    forms.add(form);

    return () => {
      forms.delete(form);
    };
  }, [form]);
};

/** The `Form`s mounted now, newest first. */
export const mountedForms = () => [...forms].toReversed();

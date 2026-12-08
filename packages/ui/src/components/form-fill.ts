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

const nameOf = (element: Element) =>
  element.getAttribute('data-field') ?? element.getAttribute('name') ?? '';

const ownerOf = (element: Element, newestFirst: UseFormReturn[]) => {
  const name = nameOf(element);
  const owner = newestFirst.find((form) => form.getValues(name) !== undefined);

  return owner ?? (element.hasAttribute('data-field') ? newestFirst[0] : undefined);
};

/** The fields of mounted forms that are on screen now, in page order. */
export const fillableFields = () => {
  const newestFirst = [...forms].toReversed();
  const seen = new Set<string>();

  return [...document.querySelectorAll('[data-field], [name]')].flatMap((element) => {
    const name = nameOf(element);
    const form = name && !seen.has(name) ? ownerOf(element, newestFirst) : undefined;

    if (!form || element.getClientRects().length === 0) return [];

    seen.add(name);

    const fill = (value: unknown) =>
      form.setValue(name, value, { shouldDirty: true, shouldTouch: true, shouldValidate: true });

    return [{ name, element, fill }];
  });
};

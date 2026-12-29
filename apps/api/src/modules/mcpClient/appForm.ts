import type { AppFormField, AppFormValues } from '@erxes/core-contract/mcpApps';
import { APP_FIELD_TYPES } from '@erxes/core-db/enums';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { askVault } from './vaultApi';

/** Text about the app service itself, such as an example from its own accounts: no use to a member. */
const SERVICE_TEXT = /withone|\bpica/i;

const memberText = (text: string | null | undefined) =>
  text && !SERVICE_TEXT.test(text) ? text : '';

const Choice = z.union([
  z.string().transform((value) => ({ value, label: value })),
  z
    .object({
      value: z.union([z.string(), z.number(), z.boolean()]).transform(String),
      label: z.string().nullish(),
      name: z.string().nullish(),
    })
    .transform(({ value, label, name }) => ({ value, label: label ?? name ?? value })),
]);

const Field = z
  .object({
    name: z.string().min(1),
    type: z.string().nullish(),
    label: z.string().nullish(),
    placeholder: z.string().nullish(),
    options: z.array(z.unknown()).nullish(),
    optional: z.boolean().nullish(),
    hidden: z.boolean().nullish(),
    value: z.union([z.string(), z.number(), z.boolean()]).nullish(),
  })
  .transform(({ name, label, placeholder, optional, hidden, value, ...field }) => {
    const options = (field.options ?? []).flatMap((option) => Choice.safeParse(option).data ?? []);
    const type = APP_FIELD_TYPES.find((known) => known === field.type) ?? 'input';
    const preset = value === null || value === '' ? undefined : value;

    return {
      name,
      type: type === 'select' && !options.length ? 'input' : type,
      label: label || name,
      placeholder: memberText(placeholder),
      options,
      optional: optional === true || preset !== undefined,
      hidden: hidden === true,
      preset,
    };
  });

const Definition = z.object({
  frontend: z.object({
    connectionForm: z
      .object({
        description: z.string().nullish(),
        formData: z.array(Field).nullish(),
      })
      .nullish(),
  }),
});

type Field = z.infer<typeof Field>;

/** What an app asks before it connects. */
export const readAppForm = async (definitionId: string) => {
  const { frontend } = await askVault(
    Definition,
    `connection-definitions/${encodeURIComponent(definitionId)}`,
  );

  const { description, formData } = frontend.connectionForm ?? {};

  return { description: memberText(description), fields: formData ?? [] };
};

/** The questions a member answers: the rest of the form is filled in for them. */
export const askedFields = (fields: Field[]): AppFormField[] =>
  fields.filter(({ hidden }) => !hidden);

const problemOf = (field: Field, value: AppFormValues[string] | undefined) => {
  if (value === undefined) return field.hidden || field.optional ? null : `Fill in ${field.label}`;

  const isChoice = field.options.some((option) => option.value === String(value));

  return field.type === 'select' && !isChoice
    ? `Choose one of the options for ${field.label}`
    : null;
};

/** The whole form: the member's answers to what it asks, and its own values for the rest. */
export const filledForm = (fields: Field[], given: AppFormValues): AppFormValues => {
  const answers = fields.map((field) => {
    const answer = field.hidden || given[field.name] === '' ? undefined : given[field.name];

    return { field, value: answer ?? field.preset };
  });

  const issues = answers.flatMap(({ field, value }) => {
    const message = problemOf(field, value);

    return message ? [{ path: ['formData', field.name], message }] : [];
  });

  const [first] = issues;

  if (first) throw fail('INVALID_INPUT', first.message, { issues });

  return Object.fromEntries(
    answers.flatMap(({ field, value }) => (value === undefined ? [] : [[field.name, value]])),
  );
};

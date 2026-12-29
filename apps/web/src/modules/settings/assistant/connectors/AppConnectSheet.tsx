import type { IntegrationScope } from '@erxes/core-contract';
import type { AppFormField, AppFormValues } from '@erxes/core-contract/mcpApps';
import type { AppConnectStep } from '@erxes/core-contract/mcpServers';
import { Form, Input, Select, Switch, Textarea } from 'erxes-ui';
import type { HTMLAttributes, ReactNode } from 'react';
import { useForm, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FormSheet } from '~/components/FormSheet';

type Answer = string | boolean;

/** Answers sit by position: a field's name is the app's own, and a dot in it would read as a path. */
interface Draft {
  answers: { value: Answer }[];
}

const INPUT_TYPES = { input: 'text', password: 'password', number: 'number' } as const;

/** Spaces around a secret or a choice are part of it; around anything else they are a slip. */
const isExact = (type: AppFormField['type']) => type === 'password' || type === 'select';

const isEmpty = (type: AppFormField['type'], value: Answer) =>
  (isExact(type) ? value : String(value).trim()) === '';

const sent = (type: AppFormField['type'], value: Answer) => {
  if (typeof value !== 'string' || isExact(type)) return value;

  return type === 'number' ? Number(value) : value.trim();
};

/** What the member filled in; an empty answer is left out, so the app's own default stands. */
const answersOf = (fields: AppFormField[], { answers }: Draft): AppFormValues =>
  Object.fromEntries(
    fields.flatMap(({ name, type }, index) => {
      const value = answers[index]?.value ?? '';

      return isEmpty(type, value) ? [] : [[name, sent(type, value)]];
    }),
  );

const AnswerInput = ({
  field: { type, placeholder, options },
  value,
  onAnswer,
  ...control
}: HTMLAttributes<HTMLElement> & {
  field: AppFormField;
  value: Answer;
  onAnswer: (answer: Answer) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  if (type === 'switch') {
    return <Switch {...control} checked={value === true} onCheckedChange={onAnswer} />;
  }

  const text = String(value);

  if (type === 'select') {
    return (
      <Select value={text || undefined} onValueChange={onAnswer}>
        <Select.Trigger {...control}>
          <Select.Value placeholder={placeholder || t('choose', 'Choose')} />
        </Select.Trigger>
        <Select.Content>
          {options.map((option) => (
            <Select.Item key={option.value} value={option.value}>
              {option.label}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    );
  }

  const shared = {
    ...control,
    placeholder,
    value: text,
    autoComplete: 'off',
    spellCheck: false,
  };

  if (type === 'textarea') {
    return <Textarea {...shared} rows={4} onChange={(event) => onAnswer(event.target.value)} />;
  }

  return (
    <Input
      {...shared}
      type={INPUT_TYPES[type]}
      onChange={(event) => onAnswer(event.target.value)}
    />
  );
};

const AnswerField = ({ field, index }: { field: AppFormField; index: number }) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });
  const { control } = useFormContext<Draft>();
  const isSwitch = field.type === 'switch';
  const required = !field.optional && !isSwitch;

  return (
    <Form.Field
      control={control}
      name={`answers.${index}.value`}
      rules={{
        validate: (value) =>
          !required || !isEmpty(field.type, value) || t('field-required', 'Fill this in'),
      }}
      render={({ field: { value, onChange } }) => (
        <Form.Item orientation={isSwitch ? 'horizontal' : 'vertical'}>
          <Form.Label required={required}>{field.label}</Form.Label>
          <Form.Control>
            <AnswerInput field={field} value={value} onAnswer={onChange} />
          </Form.Control>
          <Form.Message />
        </Form.Item>
      )}
    />
  );
};

/** What an app asks before it connects, such as its API key or the account's address. */
export const AppConnectSheet = ({
  step: { app, description, fields, isOAuth },
  scope,
  submitting,
  onSubmit,
  onClose,
  children,
}: {
  step: Extract<AppConnectStep, { kind: 'form' }>;
  scope: IntegrationScope;
  submitting: boolean;
  onSubmit: (formData: AppFormValues) => void;
  onClose: () => void;
  /** Why the app refused the last answers. */
  children: ReactNode;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'connectors' });

  const form = useForm<Draft>({
    defaultValues: {
      answers: fields.map(({ type }) => ({ value: type === 'switch' ? false : '' })),
    },
  });

  const submit = form.handleSubmit((draft) => onSubmit(answersOf(fields, draft)));

  return (
    <FormSheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={t('connect-app', 'Connect {{name}}', { name: app.name })}
      description={
        scope === 'org'
          ? t(
              'share-help',
              'Everyone’s assistant acts through the account you sign in with, so use a company account.',
            )
          : t('add-help', 'Only your assistant can use it.')
      }
      submitLabel={isOAuth ? t('continue', 'Continue') : t('connect', 'Connect')}
      submitting={submitting}
      onSubmit={(event) => void submit(event)}
    >
      <Form {...form}>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
        {fields.map((field, index) => (
          <AnswerField key={field.name} field={field} index={index} />
        ))}
        {children}
      </Form>
    </FormSheet>
  );
};

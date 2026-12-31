import { safeCurrencyDigits } from '@erxes/core-contract';
import { format } from 'date-fns';
import {
  CurrencyField,
  Input,
  isCurrencyCode,
  LookupPicker,
  Select,
  Switch,
  Textarea,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';
import type { TestField } from './testData';
import { useChoiceLabel } from './useDataLabel';
import { useTestRecords } from './useTestRecords';

type InputProps = { id: string; field: TestField; onChange: (value: unknown) => void };

const LONG_TEXT = 60;

const textOfValue = (value: unknown) => (typeof value === 'string' ? value : '');

/** A number; an amount is typed in its currency's main unit and kept in the smallest one. */
const NumberInput = ({ id, field: { kind, value, currency }, onChange }: InputProps) => {
  const digits = kind === 'money' ? safeCurrencyDigits(currency) : 0;
  const unit = 10 ** digits;

  return (
    <Input.Number
      id={id}
      value={typeof value === 'number' ? value / unit : undefined}
      scale={kind === 'money' ? digits : 6}
      onChange={(typed) => {
        const next = Math.round(Number(typed) * unit * 1e6) / 1e6;

        // The mask also reports the value it was given; only a new one is an edit.
        if (next !== (value ?? 0)) onChange(kind === 'money' ? Math.round(next) : next);
      }}
    />
  );
};

const DateValueInput = ({ id, field: { value, known }, onChange }: InputProps) => {
  const text = textOfValue(value);
  const timed = text.includes('T');

  return (
    <Input
      id={id}
      type={timed ? 'datetime-local' : 'date'}
      value={timed ? format(text, "yyyy-MM-dd'T'HH:mm") : text}
      onChange={({ target }) => {
        if (target.value) onChange(timed ? new Date(target.value).toISOString() : target.value);
        else if (known) onChange(null);
      }}
    />
  );
};

const TextInput = ({ id, field, onChange }: InputProps) => {
  const text = textOfValue(field.value);
  // Settled when it opens: swapping the input while someone types would drop their cursor.
  const [long] = useState(() => text.length > LONG_TEXT || text.includes('\n'));
  const Control = long ? Textarea : Input;

  return <Control id={id} value={text} onChange={({ target }) => onChange(target.value)} />;
};

const CurrencyInput = ({ field, onChange }: InputProps) => {
  const { currency, currencies } = useSession().organization;
  const code = textOfValue(field.value);

  return (
    <CurrencyField.SelectCurrency
      value={isCurrencyCode(code) ? code : undefined}
      currencies={[...new Set([currency, ...currencies, code])].filter(isCurrencyCode)}
      onChange={onChange}
    />
  );
};

const ChoiceInput = ({ id, field: { value, known }, onChange }: InputProps) => {
  const { t } = useTranslation('automations');
  const choiceLabel = useChoiceLabel();
  const chosen = textOfValue(value);

  return (
    <Select value={chosen} onValueChange={onChange}>
      <Select.Trigger id={id}>
        <Select.Value placeholder={t('choose', 'Choose…')} />
      </Select.Trigger>
      <Select.Content>
        {[...new Set([...(known?.options ?? []), chosen])].filter(Boolean).map((option) => (
          <Select.Item key={option} value={option}>
            {choiceLabel(option)}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

const RecordInput = ({ field, onChange }: InputProps) => {
  const { t } = useTranslation('automations');
  const [search, setSearch] = useState('');
  const { ids, lookup, searches, heldValue } = useTestRecords(field, search);
  const multiple = Array.isArray(field.value) || field.known?.type === 'tags';

  return (
    <LookupPicker
      multiple={multiple}
      lookup={lookup}
      value={ids}
      onValueChange={(next) => onChange(multiple ? next : next[0] ? heldValue(next[0]) : null)}
      placeholder={t('choose', 'Choose…')}
      onSearchChange={searches ? setSearch : undefined}
    />
  );
};

/** The control for one plain value, by its kind. Lists have `TestDataForm`'s rows. */
export const TestDataInput = (props: InputProps) => {
  switch (props.field.kind) {
    case 'number':
    case 'money':
      return <NumberInput {...props} />;
    case 'boolean':
      return (
        <Switch
          id={props.id}
          checked={props.field.value === true}
          onCheckedChange={props.onChange}
        />
      );
    case 'date':
      return <DateValueInput {...props} />;
    case 'currency':
      return <CurrencyInput {...props} />;
    case 'choice':
      return <ChoiceInput {...props} />;
    case 'record':
      return <RecordInput {...props} />;
    case 'text':
    case 'list':
      return <TextInput {...props} />;
  }
};

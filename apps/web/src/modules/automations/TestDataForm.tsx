import { IconChevronDown, IconPlus, IconX } from '@tabler/icons-react';
import { Button, cn, Input, textOf } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldLabel } from './builder/FieldLabel';
import {
  blankItem,
  holdsRows,
  rowFields,
  setAt,
  type TestField,
  type TestPayload,
  valueAt,
} from './testData';
import { TestDataInput } from './TestDataInput';
import { useDataLabel } from './useDataLabel';

type Editing = { payload: TestPayload; onChange: (next: TestPayload) => void };

const RemoveButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Button
    type="button"
    variant="ghost"
    size="icon"
    tone="muted"
    aria-label={label}
    onClick={onClick}
  >
    <IconX />
  </Button>
);

const Value = ({ field, payload, onChange }: Editing & { field: TestField }) => {
  const id = useId();
  const labelOf = useDataLabel();
  // Emptied, a value nothing declares no longer tells its kind: its control stays.
  const [emptiedKind, setEmptiedKind] = useState<TestField['kind']>();

  const shown =
    emptiedKind && field.value === '' && !field.known ? { ...field, kind: emptiedKind } : field;

  return (
    <div className={cn('min-w-0 space-y-1.5', shown.kind === 'text' && 'col-span-2')}>
      <FieldLabel htmlFor={id}>
        {labelOf(field.label)}
        {field.kind === 'money' && field.currency && ` (${field.currency})`}
      </FieldLabel>
      <TestDataInput
        id={id}
        field={shown}
        onChange={(value) => {
          if (value === '') setEmptiedKind(shown.kind);

          onChange(setAt(payload, field.path, value));
        }}
      />
    </div>
  );
};

/** A list as numbered rows to add, fill in and remove. */
const ListValue = ({ field, payload, onChange }: Editing & { field: TestField }) => {
  const { t } = useTranslation('automations');
  const labelOf = useDataLabel();
  const label = labelOf(field.label);
  const items: unknown[] = Array.isArray(field.value) ? field.value : [];
  const rows = holdsRows(field);
  // Removing a row renumbers the rest: new keys, so none keeps what its input remembered.
  const [removals, setRemovals] = useState(0);
  const setItems = (next: unknown[]) => onChange(setAt(payload, field.path, next));

  return (
    <fieldset className="col-span-2 min-w-0 space-y-2" aria-label={label}>
      <FieldLabel>{label}</FieldLabel>
      {items.map((item, index) => {
        const path = [...field.path, String(index)];
        const key = `${removals}.${path.join('.')}`;
        const name = `${label} ${index + 1}`;

        const remove = (
          <RemoveButton
            label={t('test-remove-row', 'Remove {{name}}', { name })}
            onClick={() => {
              setRemovals(removals + 1);
              setItems(items.filter((_, at) => at !== index));
            }}
          />
        );

        return rows ? (
          <div key={key} className="flex items-start gap-1 rounded-md border p-3">
            <div className="min-w-0 flex-1">
              <Values
                fields={rowFields(payload, field, index)}
                payload={payload}
                onChange={onChange}
              />
            </div>
            {remove}
          </div>
        ) : (
          <div key={key} className="flex items-center gap-1">
            <Input
              aria-label={name}
              value={textOf(item)}
              onChange={({ target }) => {
                const typed = target.value;
                const isNumber = typeof item === 'number' && typed !== '' && !isNaN(Number(typed));

                onChange(setAt(payload, path, isNumber ? Number(typed) : typed));
              }}
            />
            {remove}
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setItems([...items, blankItem(field)])}
      >
        <IconPlus />
        {t('test-add-row', 'Add')}
      </Button>
    </fieldset>
  );
};

const Values = ({ fields, ...editing }: Editing & { fields: TestField[] }) => (
  <div className="grid grid-cols-2 gap-3">
    {fields.map((field) =>
      field.kind === 'list' ? (
        <ListValue key={field.id} field={field} {...editing} />
      ) : (
        <Value key={field.id} field={field} {...editing} />
      ),
    )}
  </div>
);

/** Names a value nothing declares yet, such as one another system will send. */
const AddValue = ({ at, payload, onChange }: Editing & { at: readonly string[] }) => {
  const { t } = useTranslation('automations');
  const [name, setName] = useState('');
  const key = name.trim();
  const taken = valueAt(payload, [...at, key]) !== undefined;

  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();

        if (!key || taken) return;

        onChange(setAt(payload, [...at, key], ''));
        setName('');
      }}
    >
      <Input
        className="min-w-0 flex-1"
        value={name}
        aria-label={t('test-value-name', 'New value’s name')}
        placeholder={t('test-value-name-hint', 'Add a value, like email')}
        onChange={({ target }) => setName(target.value)}
      />
      <Button type="submit" variant="outline" disabled={!key || taken}>
        <IconPlus />
        {t('test-add-row', 'Add')}
      </Button>
    </form>
  );
};

/** The test's values in labelled inputs; ids and what the event left empty wait under "more". */
export const TestDataForm = ({
  main,
  more,
  addAt,
  ...editing
}: Editing & {
  main: TestField[];
  more: TestField[];
  /** Where new values go, when the payload takes any. */
  addAt?: readonly string[];
}) => {
  const { t } = useTranslation('automations');
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3">
      {main.length > 0 && <Values fields={main} {...editing} />}
      {addAt && <AddValue at={addAt} {...editing} />}
      {more.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          tone="muted"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <IconChevronDown className={cn('transition-transform', open && 'rotate-180')} />
          {open
            ? t('test-less-fields', 'Show less')
            : t('test-more-fields', 'More fields ({{count}})', { count: more.length })}
        </Button>
      )}
      {open && <Values fields={more} {...editing} />}
    </div>
  );
};

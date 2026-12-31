import { messageOf } from '@erxes/core-contract/client';
import { useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  amountText,
  hasValue,
  holdsRows,
  rowFields,
  type TestField,
  type TestPayload,
} from './testData';
import { useChoiceLabel, useDataLabel } from './useDataLabel';
import { useTestRecords } from './useTestRecords';

const MAX_ROWS = 3;

const usePlainText = () => {
  const { t } = useTranslation('automations');
  const { number, date, dateTime } = useFormat();
  const choiceLabel = useChoiceLabel();

  return ({ kind, value, currency }: TestField) => {
    if (typeof value === 'number')
      return kind === 'money' ? amountText(value, currency) : number(value, { maxDecimals: 6 });

    if (typeof value === 'boolean') return value ? t('yes', 'yes') : t('no', 'no');

    if (kind === 'date' && typeof value === 'string')
      return value.includes('T') ? dateTime(value) : date(value);

    return kind === 'choice' ? choiceLabel(String(value)) : String(value);
  };
};

const RecordNames = ({ field }: { field: TestField }) => {
  const { ids, lookup } = useTestRecords(field);

  return (
    <>
      {ids
        .map((id) => lookup.options.find((option) => option.value === id)?.label ?? id)
        .join(', ')}
      {lookup.error && (
        <span className="block text-xs text-destructive-text">{messageOf(lookup.error)}</span>
      )}
    </>
  );
};

const ListText = ({ field, payload }: { field: TestField; payload: TestPayload }) => {
  const { t } = useTranslation('automations');
  const plainText = usePlainText();
  const labelOf = useDataLabel();
  const items: unknown[] = Array.isArray(field.value) ? field.value : [];

  if (!holdsRows(field)) return items.map(String).join(', ');

  const rows = items.slice(0, MAX_ROWS).map((_, index) => {
    const cells = rowFields(payload, field, index).filter((cell) => hasValue(cell.value));

    return {
      key: `${field.id}.${index}`,
      title: cells.filter((cell) => cell.kind === 'text').map(plainText),
      details: cells
        .filter((cell) => cell.kind !== 'text')
        .map((cell) => `${labelOf(cell.label)}: ${plainText(cell)}`),
    };
  });

  return (
    <ul className="space-y-1">
      {rows.map(({ key, title, details }) => (
        <li key={key}>
          {title.join(' · ')}
          <span className="block text-xs text-muted-foreground">{details.join(' · ')}</span>
        </li>
      ))}
      {items.length > MAX_ROWS && (
        <li className="text-muted-foreground">
          {t('test-more-rows', '+{{count}} more', { count: items.length - MAX_ROWS })}
        </li>
      )}
    </ul>
  );
};

const ValueText = ({ field, payload }: { field: TestField; payload: TestPayload }) => {
  const plainText = usePlainText();

  if (field.kind === 'record') return <RecordNames field={field} />;

  if (field.kind === 'list') return <ListText field={field} payload={payload} />;

  return <span className="line-clamp-3">{plainText(field)}</span>;
};

/** What the test runs with, to read at a glance. Amounts carry their currency, so its own line goes. */
export const TestDataSummary = ({
  fields,
  payload,
}: {
  fields: TestField[];
  payload: TestPayload;
}) => {
  const labelOf = useDataLabel();
  const { t } = useTranslation('automations');
  const hasMoney = fields.some((field) => field.kind === 'money' && hasValue(field.value));

  const shown = fields.filter(
    (field) => hasValue(field.value) && !(hasMoney && field.kind === 'currency'),
  );

  if (!shown.length)
    return (
      <p className="text-sm text-muted-foreground">
        {t('test-data-empty', 'Nothing filled in yet.')}
      </p>
    );

  return (
    <dl className="space-y-1.5 text-sm">
      {shown.map((field) => (
        <div key={field.id} className="flex gap-3">
          <dt className="w-2/5 shrink-0 break-words text-muted-foreground">
            {labelOf(field.label)}
          </dt>
          <dd className="min-w-0 flex-1 break-words">
            <ValueText field={field} payload={payload} />
          </dd>
        </div>
      ))}
    </dl>
  );
};

import type { DataExtensionChange, DataExtensionField } from '@erxes/core-contract';
import { memberQueries } from '@erxes/core-contract/client';
import { cn, useMemberOptions } from 'erxes-ui';
import { Trans, useTranslation } from 'react-i18next';
import { idsOf, useRelationOptions } from '../form/relationOptions';
import { useValueText } from '../form/valueText';

type Change = DataExtensionChange['changes'][number];

/**
 * Ids as names: a relation's linked records and a member field's member, once known.
 * Hooks run for every line; a field of another type looks nothing up.
 */
const useNames = (change: Change, field: DataExtensionField | undefined) => {
  const ids = [...idsOf(change.from), ...idsOf(change.to)];

  const relation = useRelationOptions(
    field?.type === 'relation' ? (field.relation?.targetRecordType ?? '') : '',
    field?.type === 'relation' ? ids : [],
  );

  const members = useMemberOptions(memberQueries, field?.type === 'member', ids);
  const options = field?.type === 'member' ? members.options : (relation?.options ?? []);

  return new Map(options.map((option) => [option.value, option.label]));
};

const ChangeLine = ({ change, field }: { change: Change; field?: DataExtensionField }) => {
  const { t } = useTranslation('data', { keyPrefix: 'history' });
  const text = useValueText();
  const names = useNames(change, field);

  const read = (value: Change['from']) => {
    if (field?.type === 'relation' || field?.type === 'member') {
      const ids = idsOf(value);

      if (ids.length) return ids.map((id) => names.get(id) ?? id).join(', ');
    }

    // The field's options turn a choice's stored value into its label.
    return text({ type: change.type, options: field?.options }, value);
  };

  return (
    <li className="text-muted-foreground">
      <Trans
        t={t}
        i18nKey="changed"
        defaults="Changed <b>{{label}}</b> from {{from}} to <b>{{to}}</b>"
        values={{ label: change.label, from: read(change.from), to: read(change.to) }}
        components={{ b: <span className="font-medium text-foreground" /> }}
      />
    </li>
  );
};

/**
 * "Changed Tier from — to Gold", one line per value a write changed. With the record type's
 * `fields`, choices read as their labels and linked records and members by name.
 */
export const ChangeLines = ({
  changes,
  fields,
  className,
}: {
  changes: Change[];
  fields?: DataExtensionField[];
  className?: string;
}) => {
  if (!changes.length) return null;

  const byId = new Map(fields?.map((field) => [field.id, field]));

  return (
    <ul
      className={cn(
        'flex flex-col gap-0.5 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs',
        className,
      )}
    >
      {changes.map((change) => (
        <ChangeLine key={change.fieldId} change={change} field={byId.get(change.fieldId)} />
      ))}
    </ul>
  );
};

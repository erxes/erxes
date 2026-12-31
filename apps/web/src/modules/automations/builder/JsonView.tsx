import {
  IconBraces,
  IconHash,
  IconLetterCase,
  IconList,
  IconToggleRight,
} from '@tabler/icons-react';
import { PanelField } from 'erxes-ui';
import { z } from 'zod';

type Row = { label: string; value: unknown };

const Json = z.record(z.string(), z.unknown());

const List = z.array(z.unknown());

const NO_LABELS: ReadonlyMap<string, string> = new Map();

const rowsOf = (value: unknown, labels = NO_LABELS, prefix = ''): Row[] => {
  const object = Json.safeParse(value).data;

  if (object && !Array.isArray(value))
    return Object.entries(object).flatMap(([key, item]) =>
      rowsOf(item, labels, prefix ? `${prefix} › ${key}` : (labels.get(key) ?? key)),
    );

  return [{ label: prefix, value }];
};

const iconOf = (value: unknown) => {
  if (typeof value === 'number') return IconHash;

  if (typeof value === 'boolean') return IconToggleRight;

  if (List.safeParse(value).success) return IconList;

  return typeof value === 'string' ? IconLetterCase : IconBraces;
};

const textOf = (value: unknown): string => {
  if (value === null || value === undefined) return '—';

  if (typeof value === 'boolean') return value ? 'Yes' : 'No';

  if (typeof value === 'string' || typeof value === 'number') return String(value);

  const list = List.safeParse(value).data;

  return list ? list.map(textOf).join(', ') : JSON.stringify(value);
};

/** A value's parts as rows, its own keys named by `labels` where they are given. */
export const JsonView = ({
  value,
  labels,
}: {
  value: unknown;
  labels?: ReadonlyMap<string, string>;
}) => {
  const rows = rowsOf(value, labels);

  if (rows.length === 1 && !rows[0]?.label) return <span className="text-xs">{textOf(value)}</span>;

  return (
    <div>
      {rows.map((row) => (
        <PanelField key={row.label} label={row.label} icon={iconOf(row.value)} cell={false}>
          <span className="block text-xs whitespace-pre-wrap break-words">{textOf(row.value)}</span>
        </PanelField>
      ))}
    </div>
  );
};

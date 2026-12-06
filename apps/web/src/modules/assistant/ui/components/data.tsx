import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { BadgeApi, StatApi, TableApi } from '@erxes/assistant-catalog';
import { REFERENCE_PATTERN } from '@erxes/core-contract';
import { Badge as UiBadge, cn } from 'erxes-ui';
import { ReplyTable } from '../../Markdown';
import { ReferenceChip, TableChips } from '../../RecordChip';
import { numbered } from './children';

const BADGE_VARIANTS = {
  neutral: 'secondary',
  info: 'info',
  good: 'success',
  warning: 'warning',
  bad: 'destructive',
} as const;

const CHANGE_TONES = {
  neutral: 'text-muted-foreground',
  good: 'text-(--success-text)',
  bad: 'text-destructive-text',
} as const;

export const Stat = createComponentImplementation(StatApi, ({ props }) => (
  <div className="flex min-w-28 flex-1 flex-col gap-0.5 rounded-md border bg-background px-3 py-2">
    <span className="truncate text-xs text-muted-foreground">{props.label}</span>
    <span className="flex flex-wrap items-baseline gap-x-1.5">
      <span className="text-base font-semibold tabular-nums">{props.value}</span>
      {props.change && (
        <span className={cn('text-xs font-medium', CHANGE_TONES[props.tone ?? 'neutral'])}>
          {props.change}
        </span>
      )}
    </span>
  </div>
));

export const Badge = createComponentImplementation(BadgeApi, ({ props }) => (
  <UiBadge variant={BADGE_VARIANTS[props.tone ?? 'neutral']} className="self-start">
    {props.text}
  </UiBadge>
));

const cellParts = (text: string) => {
  const parts: ({ at: number } & ({ text: string } | { handle: string }))[] = [];
  let from = 0;

  for (const match of text.matchAll(REFERENCE_PATTERN)) {
    if (match.index > from) parts.push({ at: from, text: text.slice(from, match.index) });

    parts.push({ at: match.index, handle: match[1] ?? '' });
    from = match.index + match[0].length;
  }

  if (from < text.length) parts.push({ at: from, text: text.slice(from) });

  return parts;
};

export const CellText = ({ text }: { text: string }) =>
  cellParts(text).map((part) =>
    'handle' in part ? (
      <ReferenceChip key={part.at} handle={part.handle} />
    ) : (
      <span key={part.at}>{part.text}</span>
    ),
  );

export const Table = createComponentImplementation(TableApi, ({ props }) => (
  <ReplyTable>
    <thead className="bg-muted/80">
      <tr>
        {numbered(props.columns).map(({ item: column, at }) => (
          <th
            key={at}
            className={cn(
              'px-2 py-1.5 text-left text-xs font-semibold',
              column.align === 'end' && 'text-right',
            )}
          >
            {column.label}
          </th>
        ))}
      </tr>
    </thead>
    <tbody className="divide-y divide-border">
      <TableChips>
        {numbered(props.rows).map(({ item: row, at: line }) => (
          <tr key={line}>
            {numbered(props.columns).map(({ item: column, at }) => (
              <td
                key={at}
                className={cn(
                  'px-2 py-1.5 align-top text-sm',
                  column.align === 'end' && 'text-right tabular-nums',
                )}
              >
                <CellText text={row[at] ?? ''} />
              </td>
            ))}
          </tr>
        ))}
      </TableChips>
    </tbody>
  </ReplyTable>
));

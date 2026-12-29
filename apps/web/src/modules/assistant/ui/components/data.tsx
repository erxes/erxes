import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { BadgeApi, StatApi, TableApi } from '@erxes/assistant-catalog';
import { REFERENCE_PATTERN } from '@erxes/core-contract';
import { Badge as UiBadge, cn } from 'erxes-ui';
import { ReplyTable } from '../../Markdown';
import { ReferenceChip, TableChips } from '../../RecordChip';
import { numbered } from './children';
import { changeSign } from './values';

const BADGE_VARIANTS = {
  neutral: 'secondary',
  info: 'info',
  good: 'success',
  warning: 'warning',
  bad: 'destructive',
} as const;

const CHANGE_TONES = {
  neutral: 'bg-muted text-muted-foreground',
  info: 'bg-(--info)/12 text-(--info-text)',
  good: 'bg-(--success)/12 text-(--success-text)',
  warning: 'bg-(--warning)/15 text-warning',
  bad: 'bg-(--destructive)/12 text-destructive-text',
} as const;

export const Stat = createComponentImplementation(StatApi, ({ props }) => (
  <div className="flex min-w-32 flex-1 flex-col items-start gap-1 rounded-lg border bg-background px-3 py-2.5">
    <span className="max-w-full truncate text-xs text-muted-foreground">{props.label}</span>
    <span className="text-xl leading-tight font-semibold tracking-tight whitespace-nowrap">
      {props.value}
    </span>
    {props.change && (
      <span
        className={cn(
          'rounded-full px-1.5 text-xs font-medium whitespace-nowrap',
          CHANGE_TONES[props.tone ?? 'neutral'],
        )}
      >
        {props.change}
      </span>
    )}
  </div>
));

const SIGN_TONES = { gain: 'text-(--success-text)', loss: 'text-destructive-text' } as const;

/** A change's colour by its sign: a gain green, a loss red, anything else as it is. */
const signTone = (text: string) => {
  const sign = changeSign(text);

  return sign && SIGN_TONES[sign];
};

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
  <figure className="flex min-w-0 flex-col gap-2">
    {props.title && <figcaption className="text-sm font-medium">{props.title}</figcaption>}
    <ReplyTable>
      <thead className="bg-muted/80">
        <tr>
          {numbered(props.columns).map(({ item: column, at }) => (
            <th
              key={at}
              className={cn(
                'px-2.5 py-1.5 text-left text-xs font-medium whitespace-nowrap text-muted-foreground',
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
            <tr
              key={line}
              className={cn(line + 1 === props.highlight && 'bg-muted/60 font-semibold')}
            >
              {numbered(props.columns).map(({ item: column, at }) => (
                <td
                  key={at}
                  className={cn(
                    'px-2.5 py-1.5 align-top text-sm',
                    column.align === 'end' && 'text-right whitespace-nowrap tabular-nums',
                    column.signed && signTone(row[at] ?? ''),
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
  </figure>
));

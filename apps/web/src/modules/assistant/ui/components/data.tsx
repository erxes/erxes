import { createComponentImplementation } from '@erxes/assistant-catalog/react';
import { BadgeApi, StatApi, TableApi } from '@erxes/assistant-catalog';
import { REFERENCE_PATTERN } from '@erxes/core-contract';
import { IconTrendingDown, IconTrendingUp } from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { ReferenceChip, TableChips } from '../../RecordChip';
import { numbered } from './children';
import { changeSign, textOf } from './values';

const TONE_STYLES = {
  neutral: {
    pill: 'border-(--a2-border) bg-(--a2-surface-sunk) text-(--a2-ink-muted)',
    dot: 'bg-(--a2-ink-subtle)',
    rail: 'transparent',
  },
  info: {
    pill: 'border-(--a2-info-border) bg-(--a2-info-soft) text-(--a2-info-ink)',
    dot: 'bg-(--a2-info)',
    rail: 'linear-gradient(90deg, var(--a2-info), transparent)',
  },
  good: {
    pill: 'border-(--a2-good-border) bg-(--a2-good-soft) text-(--a2-good-ink)',
    dot: 'bg-(--a2-good)',
    rail: 'linear-gradient(90deg, var(--a2-good), transparent)',
  },
  warning: {
    pill: 'border-(--a2-warning-border) bg-(--a2-warning-soft) text-(--a2-warning-ink)',
    dot: 'bg-(--a2-warning)',
    rail: 'linear-gradient(90deg, var(--a2-warning), transparent)',
  },
  bad: {
    pill: 'border-(--a2-bad-border) bg-(--a2-bad-soft) text-(--a2-bad-ink)',
    dot: 'bg-(--a2-bad)',
    rail: 'linear-gradient(90deg, var(--a2-bad), transparent)',
  },
} as const;

export const Stat = createComponentImplementation(StatApi, ({ props }) => {
  const tone = TONE_STYLES[props.tone ?? 'neutral'];
  const change = textOf(props.change);
  const sign = change ? changeSign(change) : null;

  return (
    <div
      style={{ '--a2-stat-rail': tone.rail }}
      className="a2-stat flex min-w-36 flex-1 flex-col items-start gap-1.5"
    >
      <span className="max-w-full truncate text-2xs font-semibold tracking-wider text-(--a2-ink-muted) uppercase">
        {textOf(props.label)}
      </span>
      <div className="flex w-full items-baseline justify-between gap-2">
        <span className="text-2xl leading-tight font-semibold tracking-tight whitespace-nowrap text-(--a2-ink) tabular-nums">
          {textOf(props.value)}
        </span>
        {change && (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums',
              tone.pill,
            )}
          >
            {sign === 'gain' && <IconTrendingUp aria-hidden className="size-3" />}
            {sign === 'loss' && <IconTrendingDown aria-hidden className="size-3" />}
            {change}
          </span>
        )}
      </div>
    </div>
  );
});

export const Badge = createComponentImplementation(BadgeApi, ({ props }) => {
  const tone = TONE_STYLES[props.tone ?? 'neutral'];

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 self-start rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        tone.pill,
      )}
    >
      <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', tone.dot)} />
      {textOf(props.text)}
    </span>
  );
});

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

const SignedCell = ({ text }: { text: string }) => {
  const sign = changeSign(text);

  if (!sign) return <CellText text={text} />;

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums',
        sign === 'gain' ? TONE_STYLES.good.pill : TONE_STYLES.bad.pill,
      )}
    >
      {text}
    </span>
  );
};

export const Table = createComponentImplementation(TableApi, ({ props }) => (
  <figure className="a2-card flex min-w-0 flex-col overflow-hidden">
    {props.title && (
      <figcaption className="flex items-center justify-between gap-2 border-b border-(--a2-border) px-4 py-2.5">
        <span className="text-sm font-semibold tracking-tight text-(--a2-ink)">{props.title}</span>
        <span className="rounded-full bg-(--a2-surface-sunk) px-2 py-0.5 text-2xs font-medium text-(--a2-ink-muted) tabular-nums">
          {props.rows.length}
        </span>
      </figcaption>
    )}
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-(--a2-border) bg-(--a2-surface-sunk)">
            {numbered(props.columns).map(({ item: column, at }) => (
              <th
                key={at}
                scope="col"
                className={cn(
                  'px-3.5 py-2.5 text-2xs font-semibold tracking-wider whitespace-nowrap text-(--a2-ink-muted) uppercase',
                  column.align === 'end' && 'text-right',
                )}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-(--a2-border)">
          <TableChips>
            {numbered(props.rows).map(({ item: row, at: line }) => {
              const highlighted = line + 1 === props.highlight;

              return (
                <tr
                  key={line}
                  className={cn(
                    'transition-colors hover:bg-(--a2-surface-hover)',
                    highlighted && 'bg-(--a2-accent-soft) font-semibold',
                  )}
                >
                  {numbered(props.columns).map(({ item: column, at }) => {
                    const value = row[at] ?? '';

                    return (
                      <td
                        key={at}
                        className={cn(
                          'px-3.5 py-2.5 align-middle text-sm text-(--a2-ink)',
                          highlighted && at === 0 && 'a2-table-accent',
                          column.align === 'end' && 'text-right whitespace-nowrap tabular-nums',
                        )}
                      >
                        {column.signed ? <SignedCell text={value} /> : <CellText text={value} />}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </TableChips>
        </tbody>
      </table>
    </div>
  </figure>
));

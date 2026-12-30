import type { MouseEvent, ReactNode } from 'react';
import { Avatar } from '../../components/avatar';
import { Skeleton } from '../../components/skeleton';
import { cn } from '../../lib/utils';
import { readImage } from '../../utils/core';
import { type RecordRef, useOpenRecord } from './openRecord';

/** The look of a record's name: its avatar, then the name underlined as the link it is. */
export const RECORD_CHIP =
  'inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-sm bg-muted px-2 text-sm font-medium text-foreground';

/** How a record's name reads as text, as a chip, or as a whole row of a list. */
const LOOKS = {
  // A record table's rows have no line height, where a cut name would show nothing.
  text: {
    base: 'max-w-full min-w-0 rounded-sm in-[td]:leading-5',
    // A list's names all open. In a record, beside plain text (`data-record-links`: a field's
    // value, the line under the title), the underline tells which words do.
    link: 'decoration-muted-foreground/60 underline-offset-2 hover:underline in-data-record-links:underline',
  },
  chip: { base: RECORD_CHIP, link: 'hover:bg-accent' },
  row: {
    base: 'flex min-h-9 w-full min-w-0 items-center gap-3 rounded-md px-2 py-1.5 text-sm',
    link: 'hover:bg-accent',
  },
};

/** A chip's avatar and name. `linked` underlines the name. */
export const RecordFace = ({
  name,
  avatarUrl,
  failed = false,
  linked,
}: {
  name: string;
  avatarUrl: string | null | undefined;
  failed?: boolean;
  linked: boolean;
}) => (
  <>
    {/* The name beside it says it all, so its initial is not read out. */}
    <Avatar size="default" className="flex-none" aria-hidden="true">
      <Avatar.Image src={readImage(avatarUrl ?? undefined)} />
      <Avatar.Fallback>{name.charAt(0)}</Avatar.Fallback>
    </Avatar>
    <span
      className={cn(
        'truncate py-0.5',
        linked && 'underline decoration-muted-foreground/60 underline-offset-2',
        failed && 'text-destructive-text',
      )}
    >
      {name}
    </span>
  </>
);

/** Whether the browser should follow the link itself: a new tab or window, or a download. */
const isBrowserClick = (event: MouseEvent) =>
  event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;

/**
 * Any content as a link to a record.
 * A click opens the record in core's side panel, and Ctrl, ⌘ or middle click its own page in a
 * new tab. Outside erxes it is only the content.
 * `<RecordLink record={{ contentType: 'sales:deal', contentId }}>{deal.name}</RecordLink>`. `look`
 * is `text`, `chip` (what `RecordChip` draws) or `row`: one record of a list, its details beside
 * the name.
 */
export const RecordLink = ({
  record,
  title,
  look = 'text',
  className,
  children,
}: {
  /** `tab` opens it on one of its tabs, as `useOpenRecord().open` does. */
  record: RecordRef & { tab?: string };
  /** The whole name on hover, where it may be cut. */
  title?: string;
  look?: keyof typeof LOOKS;
  className?: string;
  children: ReactNode;
}) => {
  const { open, canOpen, hrefOf } = useOpenRecord();
  const href = hrefOf(record);
  const { base, link } = LOOKS[look];

  const linkClassName = cn(
    base,
    link,
    'cursor-pointer text-left focus-visible:shadow-focus focus-visible:outline-hidden',
    className,
  );

  if (!canOpen) {
    return (
      <span title={title} className={cn(base, className)}>
        {children}
      </span>
    );
  }

  // Its type has no page, or its plugin still loads.
  if (!href) {
    return (
      <button
        type="button"
        title={title}
        data-panel-inline=""
        className={linkClassName}
        onClick={(event) => {
          event.stopPropagation();
          open(record);
        }}
      >
        {children}
      </button>
    );
  }

  return (
    <a
      href={href}
      title={title}
      data-panel-inline=""
      className={linkClassName}
      onClick={(event) => {
        // The row or cell around it has its own click.
        event.stopPropagation();

        if (isBrowserClick(event)) return;

        event.preventDefault();
        open(record);
      }}
    >
      {children}
    </a>
  );
};

/**
 * A record as a chip: its avatar and name, a link to it.
 * A click opens the record in core's side panel, Ctrl, ⌘ or middle click its own page in a new
 * tab; outside erxes it is only the name. A record that can't be read says why, and still opens
 * to show it.
 */
export const RecordChip = ({
  record,
  name,
  avatarUrl,
  loading,
  failed,
}: {
  record: RecordRef;
  name: string;
  avatarUrl: string | null | undefined;
  loading: boolean;
  failed: boolean;
}) => {
  const { canOpen } = useOpenRecord();

  if (loading) return <Skeleton radius="sm" className="h-7 w-28" />;

  return (
    <RecordLink record={record} title={name} look="chip">
      <RecordFace name={name} avatarUrl={avatarUrl} failed={failed} linked={canOpen} />
    </RecordLink>
  );
};

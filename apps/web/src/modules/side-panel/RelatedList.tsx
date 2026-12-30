import { IconChevronRight, IconPin, IconPinnedOff, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Button,
  cn,
  IconTip,
  PanelSection,
  RecordLink,
  Skeleton,
  type TRelatedRecord,
  useFormat,
  useOpenRecord,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useTranslation } from 'react-i18next';
import { usePinnedRelations } from './pinnedRelations';
import type { IRecordRelation } from './recordSidePanelTypes';

/** The latest records a line shows under its name. */
const LATEST = 2;

/** One of the related records: its name, a detail and its status. A click opens it on top. */
const RelatedRecord = ({ title, detail, status, statusVariant, ...record }: TRelatedRecord) => (
  <li>
    <RecordLink record={record} title={title} look="row">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
      </span>
      {status && (
        <Badge variant={statusVariant ?? 'secondary'} className="max-w-32 flex-none">
          <span className="truncate">{status}</span>
        </Badge>
      )}
    </RecordLink>
  </li>
);

/** The line's buttons: keep the list as a tab, and add a record to it. */
const RelationActions = ({ relation }: { relation: IRecordRelation }) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const { openNew } = useOpenRecord();
  const { isPinned, togglePin } = usePinnedRelations();
  const pinned = isPinned(relation.value);
  const draft = relation.draft?.();
  const pinLabel = pinned ? t('unpin-tab', 'Remove from tabs') : t('pin-tab', 'Keep as a tab');
  const addLabel = t('add-related', 'Add to {{list}}', { list: relation.label });

  return (
    <div className="flex flex-none items-center">
      <IconTip label={pinLabel}>
        <Button
          variant="ghost"
          size="icon"
          tone="muted"
          aria-label={`${pinLabel}: ${relation.label}`}
          aria-pressed={pinned}
          className={cn(
            !pinned &&
              'opacity-0 group-focus-within/relation:opacity-100 group-hover/relation:opacity-100 pointer-coarse:opacity-100',
          )}
          onClick={() => togglePin(relation.value)}
        >
          {pinned ? <IconPinnedOff /> : <IconPin />}
        </Button>
      </IconTip>
      {draft && (
        <IconTip label={addLabel}>
          <Button
            variant="ghost"
            size="icon"
            tone="muted"
            aria-label={addLabel}
            onClick={() => openNew(draft.contentType, draft.defaults)}
          >
            <IconPlus />
          </Button>
        </IconTip>
      )}
    </div>
  );
};

/** One list's line: its name, which opens the whole list, how many it holds and its buttons. */
const RelationLine = ({
  relation,
  count,
  onOpen,
  children,
}: {
  relation: IRecordRelation;
  count?: ReactNode;
  onOpen: () => void;
  children?: ReactNode;
}) => (
  <li className="group/relation">
    <div className="flex min-h-9 items-center gap-1">
      <button
        type="button"
        onClick={onOpen}
        className="-ml-2 flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent focus-visible:shadow-focus focus-visible:outline-hidden"
      >
        <relation.icon className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
        <span className="truncate font-medium">{relation.label}</span>
        <span className="text-muted-foreground tabular-nums">{count}</span>
        <IconChevronRight
          className="ml-auto size-4 flex-none text-muted-foreground opacity-60"
          aria-hidden="true"
        />
      </button>
      <RelationActions relation={relation} />
    </div>
    {children}
  </li>
);

/** A line that reads its count and its latest records. */
const CountedRelation = ({
  relation,
  related,
  onOpen,
}: {
  relation: IRecordRelation;
  related: NonNullable<IRecordRelation['related']>;
  onOpen: () => void;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const format = useFormat();
  const { data, isPending } = useQuery(related());
  const latest = data?.records.slice(0, LATEST) ?? [];

  return (
    <RelationLine
      relation={relation}
      count={isPending ? <Skeleton className="h-3.5 w-5" /> : data && format.number(data.total)}
      onOpen={onOpen}
    >
      {latest.length > 0 && (
        <ul className="ml-4 flex flex-col">
          {latest.map((record) => (
            <RelatedRecord key={record.contentId} {...record} />
          ))}
        </ul>
      )}
      {data && data.total > latest.length && latest.length > 0 && (
        <Button variant="ghost" tone="muted" className="ml-3" onClick={onOpen}>
          {t('show-all', 'Show all {{count}}', { count: data.total })}
        </Button>
      )}
    </RelationLine>
  );
};

/**
 * What other records this one has: each plugin's list with its count and latest records, instead
 * of a tab each. A name opens the whole list as a tab, which a member can keep.
 */
export const RelatedList = ({
  relations,
  onOpen,
}: {
  relations: IRecordRelation[];
  onOpen: (value: string) => void;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });

  if (relations.length === 0) return null;

  return (
    <PanelSection title={t('related', 'Related')}>
      <ul className="flex flex-col gap-1">
        {relations.map((relation) => {
          const line = { relation, onOpen: () => onOpen(relation.value) };

          return (
            <ErrorBoundary
              key={relation.value}
              onError={(error) => console.error(`[plugins] ${relation.value} has no count`, error)}
              // The plugin's query or draft is broken: its list still opens.
              fallback={<RelationLine {...line} relation={{ ...relation, draft: undefined }} />}
            >
              {relation.related ? (
                <CountedRelation {...line} related={relation.related} />
              ) : (
                <RelationLine {...line} />
              )}
            </ErrorBoundary>
          );
        })}
      </ul>
    </PanelSection>
  );
};

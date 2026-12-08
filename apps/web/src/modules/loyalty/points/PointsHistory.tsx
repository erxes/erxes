import type { LoyaltyEntry, LoyaltyProgram } from '@erxes/core-contract';
import { memberQueries, orpc } from '@erxes/core-contract/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  Button,
  cn,
  memberName,
  PanelSection,
  RelativeDateDisplay,
  Spinner,
  useFormat,
  useMembersById,
} from 'erxes-ui';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';
import { pluginTitle, useInstalledPlugins } from '~/modules/products/useCatalogContext';
import { type LoyaltyT, useLoyaltyT } from '../i18n';
import type { LoyaltyOwner } from '../useLoyalty';

/** What an entry did, in words; a reversal by the sign of its points. */
const kindOf = (entry: LoyaltyEntry, t: LoyaltyT) => {
  if (entry.kind !== 'reverse') return t(`kind.${entry.kind}`);

  return entry.amount < 0 ? t('kind.reverse-earn') : t('kind.reverse-spend');
};

/** One change: what it was, in which programme, its points, who and what for, and when. */
const EntryRow = ({
  entry,
  program,
  member,
}: {
  entry: LoyaltyEntry;
  /** Named when the organisation has more than one programme. */
  program: string | undefined;
  /** The member who adjusted it, by name. */
  member: string | undefined;
}) => {
  const t = useLoyaltyT();
  const fmt = useFormat();
  const { plugins } = useInstalledPlugins();

  // Who wrote it, for what, and its note: "Sales · order R1 · Welcome gift". A merge's
  // record is the owner merged in, who is gone.
  const details = [
    entry.source === 'core' ? member : pluginTitle(plugins, entry.source),
    entry.kind !== 'merge' && entry.targetType && `${entry.targetType} ${entry.targetId ?? ''}`,
    entry.note,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <li className="flex flex-col gap-0.5 py-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">
          {kindOf(entry, t)}
          {program && <span className="font-normal text-muted-foreground"> · {program}</span>}
        </span>
        <span
          className={cn(
            'tabular-nums',
            entry.amount > 0 && 'text-success-text',
            entry.amount < 0 && 'text-destructive-text',
          )}
        >
          {`${entry.amount > 0 ? '+' : ''}${fmt.number(entry.amount)}`}
        </span>
      </div>
      <div className="flex items-center gap-2 text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{details}</span>
        <RelativeDateDisplay value={entry.createdAt} render={<span className="shrink-0" />}>
          <RelativeDateDisplay.Value value={entry.createdAt} />
        </RelativeDateDisplay>
      </div>
    </li>
  );
};

const EntryList = ({
  entries,
  programs,
}: {
  entries: LoyaltyEntry[];
  programs: LoyaltyProgram[];
}) => {
  const members = useMembersById(
    entries.map((entry) => entry.createdBy),
    memberQueries,
  );

  const nameOf = (id: string | null) => {
    const member = id ? members.get(id) : undefined;

    return member && memberName(member);
  };

  return (
    <ul className="divide-y px-1">
      {entries.map((entry) => (
        <EntryRow
          key={entry.id}
          entry={entry}
          program={
            programs.length > 1
              ? programs.find((program) => program.id === entry.programId)?.name
              : undefined
          }
          member={nameOf(entry.createdBy)}
        />
      ))}
    </ul>
  );
};

/**
 * Every change to the owner's points, newest first, in all programmes; older ones load on
 * demand. `quiet` leaves out the line saying there is none (the tab already says why).
 */
export const PointsHistory = ({
  owner,
  programs,
  quiet,
}: {
  owner: LoyaltyOwner;
  programs: LoyaltyProgram[];
  quiet: boolean;
}) => {
  const t = useLoyaltyT();

  const history = useInfiniteQuery(
    orpc.loyalty.entries.infiniteOptions({
      input: (page) => ({ ...page, ...owner }),
      ...forwardPaging(20),
    }),
  );

  const entries = history.data?.pages.flatMap((page) => page.data) ?? [];

  if (quiet && !history.isError && !entries.length) return null;

  return (
    <PanelSection title={t('tab.history')}>
      <QueryState
        query={history}
        isEmpty={() => !entries.length}
        empty={<p className="px-1 py-2 text-xs text-muted-foreground">{t('tab.history-empty')}</p>}
      >
        {() => (
          <>
            <EntryList entries={entries} programs={programs} />
            {history.hasNextPage && (
              <Button
                variant="outline"
                size="sm"
                className="self-center"
                disabled={history.isFetchingNextPage}
                onClick={() => void history.fetchNextPage()}
              >
                {history.isFetchingNextPage && <Spinner size="sm" />}
                {t('tab.older')}
              </Button>
            )}
          </>
        )}
      </QueryState>
    </PanelSection>
  );
};

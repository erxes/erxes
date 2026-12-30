import { IconChevronRight } from '@tabler/icons-react';
import { useAtomValue } from 'jotai';
import type { ElementType, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePanelRecordType, usePanelTypeWords } from './panelRecordTypes';
import { recordNamesState } from './recordNames';
import { NEW_RECORD_ID, parseSidePanelRecord } from './sidePanelPaths';
import { useSidePanel } from './useSidePanel';

/** The records behind the open one that show by name; Back reaches the ones before them. */
const SHOWN_BEHIND = 2;

/** One record behind the open one: its name, or its type until it loads. A click returns to it. */
const TrailStep = ({ path, onOpen }: { path: string; onOpen: () => void }) => {
  const record = parseSidePanelRecord(path);
  const { type } = usePanelRecordType(record?.contentType ?? '');
  const words = usePanelTypeWords(type);
  const kept = useAtomValue(recordNamesState)[path];
  const name = kept || (record?.contentId === NEW_RECORD_ID ? words.newTitle : words.title);

  return (
    <>
      <button
        type="button"
        title={name}
        onClick={onOpen}
        className="max-w-36 min-w-0 cursor-pointer truncate rounded-sm px-1 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:shadow-focus focus-visible:outline-hidden"
      >
        {name}
      </button>
      <IconChevronRight className="size-3.5 flex-none text-muted-foreground" aria-hidden="true" />
    </>
  );
};

/**
 * Where the open record is, in the panel's header bar: the records it was opened from, each a
 * click away, then what it is. Its own name is the heading below.
 */
export const RecordTrail = ({ icon: Icon, label }: { icon?: ElementType; label: ReactNode }) => {
  const { t } = useTranslation('common', { keyPrefix: 'side-panel' });
  const { history, backTo } = useSidePanel();
  const from = Math.max(0, history.length - SHOWN_BEHIND);

  return (
    <nav
      aria-label={t('trail', 'Opened from')}
      className="flex min-w-0 items-center gap-0.5 text-sm font-normal"
    >
      {history.slice(from).map((path, index) => (
        // A record can be behind twice, once per depth.
        <TrailStep
          key={`${from + index}:${path}`}
          path={path}
          onOpen={() => backTo(from + index)}
        />
      ))}
      <span className="flex min-w-0 items-center gap-1.5 px-1 font-medium">
        {Icon && <Icon className="size-4 flex-none text-muted-foreground" aria-hidden="true" />}
        <span className="truncate">{label}</span>
      </span>
    </nav>
  );
};

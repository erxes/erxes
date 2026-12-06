import { useCallback, useRef } from 'react';
import type { RecordRef } from '../modules/records/openRecord';
import type { TDraftExtensionSave, TRecordExtensionContacts } from '../types/UIConfig';
import { hostComponent } from './host-component';

/** What the host component of a record's extensions is given. */
export type RecordExtensionsProps = RecordRef & {
  /** The record's customer and company, for the sections that offer by them. */
  contacts?: TRecordExtensionContacts;
};

const detail = hostComponent<RecordExtensionsProps>();

/** Registers how other plugins' record sections draw. Web calls it at startup. */
export const setRecordExtensions = detail.set;

/**
 * Other plugins' sections on a record of this plugin's.
 * A repair shop's vehicle on a deal. A record type's Detail slot renders
 * `<RecordExtensions contentType="sales:deal" contentId={id} contacts={…} />` where they go:
 * each installed plugin the member may use draws its `recordExtensions` for the type under its
 * title, all but those for every record, which core draws. `contacts` shares the record's customer and company, and with `onChange` lets a section
 * set them. Outside erxes it draws nothing.
 */
export const RecordExtensions = detail.Host;

const card = hostComponent<RecordRef>();

/** Registers how other plugins' lines on a record's card draw. Web calls it at startup. */
export const setRecordCardExtensions = card.set;

/**
 * Other plugins' lines on a card of this plugin's record.
 * A deal's car on the board. A record type's card renders
 * `<RecordCardExtensions contentType="sales:deal" contentId={id} />` where they go: each installed
 * plugin the member may use draws its `recordExtensions`' `Card`. Outside erxes it draws nothing.
 */
export const RecordCardExtensions = card.Host;

/** What the host component of a draft's extensions is given. */
export type DraftExtensionsProps = {
  contentType: string;
  defaults: Record<string, unknown>;
  /** The draft's customer and company as the member fills them in. */
  contacts?: TRecordExtensionContacts;
  /** Each section hands what it saves under its own key; `null` takes it back. */
  onSave: (key: string, save: TDraftExtensionSave | null) => void;
};

const draft = hostComponent<DraftExtensionsProps>();

/** Registers how other plugins' draft sections draw. Web calls it at startup. */
export const setDraftExtensions = draft.set;

/**
 * Other plugins' sections in a draft of this plugin's, and their saves.
 * `const extensions = useDraftExtensions('sales:deal', defaults, contacts)`: render
 * `extensions.sections` in the draft's form, and once the record is saved,
 * `await extensions.save(id)` before `onCreated(id)`. `contacts` shares the draft's customer and
 * company as the member fills them in. A section that fails to save says so itself; the others
 * still save.
 */
export const useDraftExtensions = (
  contentType: string,
  defaults: Record<string, unknown>,
  contacts?: TRecordExtensionContacts,
) => {
  const saves = useRef(new Map<string, TDraftExtensionSave>());

  const onSave = useCallback((key: string, save: TDraftExtensionSave | null) => {
    if (save) saves.current.set(key, save);
    else saves.current.delete(key);
  }, []);

  const save = useCallback(async (contentId: string) => {
    await Promise.allSettled([...saves.current.values()].map((run) => run(contentId)));
  }, []);

  return {
    sections: (
      <draft.Host
        contentType={contentType}
        defaults={defaults}
        contacts={contacts}
        onSave={onSave}
      />
    ),
    save,
  };
};

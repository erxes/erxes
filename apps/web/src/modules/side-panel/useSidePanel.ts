import { ContactState } from '@erxes/core-contract';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import { stored } from 'erxes-ui';
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { z } from 'zod';
import {
  dismissPathIn,
  openPathIn,
  type PanelNow,
  replaceRecordIn,
  setTabIn,
  usePanelRoute,
} from './panelNavigation';
import {
  type IOpenRecordOptions,
  PanelOpenRecordContext,
  SidePanelNavigatorContext,
  SidePanelRecordPathContext,
} from './recordView';
import {
  getSidePanelRecordPath,
  NEW_RECORD_ID,
  openingWidth,
  parseSidePanelRecord,
  SIDE_PANEL_ROOT_PATH,
  SIDE_PANEL_WIDTH,
  type TRelationEntity,
} from './sidePanelPaths';

// The width the user dragged the panel to, kept across reloads.
export const sidePanelWidthState = stored({
  key: 'erxes:side-panel:width',
  schema: z.number().min(SIDE_PANEL_WIDTH.min).max(SIDE_PANEL_WIDTH.max),
  initial: openingWidth(window.innerWidth),
});

/** Where a record opens from a list or board: beside the page, or on its own page. */
const RECORD_OPEN_MODES = ['panel', 'page'] as const;

export const RecordOpenMode = z.enum(RECORD_OPEN_MODES);

export type TRecordOpenMode = z.infer<typeof RecordOpenMode>;

// The member's choice, kept across reloads like the theme.
export const recordOpenModeState = stored({
  key: 'erxes:side-panel:open-mode',
  schema: RecordOpenMode,
  initial: 'panel',
});

/** A top-level open: the panel path it opened and the one it left (null: no panel). */
export interface ISidePanelOpen {
  path: string;
  from: string | null;
}

/**
 * The last top-level open, a new object each time; null before the first. Records opened from
 * inside one (stacked) leave it as is. It changes before the router moves the URL, so `path`
 * tells when the open has landed and `from` when it has not yet.
 */
export const sidePanelSessionState = atom<ISidePanelOpen | null>(null);

/** What a draft starts with, from its opener (a contact's lead stage, a plugin's stage). */
type DraftDefaults = Record<string, unknown>;

export interface ISidePanelDraft {
  contentType: string;
  defaults: DraftDefaults;
  /** The opener waiting for the saved record's id, e.g. a picker that picks it. */
  onCreated?: (id: string) => void;
}

/** What a new contact starts with: a lead in a stage, or a customer. */
const ContactDraft = z.object({
  state: ContactState.optional(),
  leadStageId: z.string().optional(),
});

export const sidePanelDraftState = atom<ISidePanelDraft | null>(null);
export const SidePanelDraftContext = createContext<ISidePanelDraft | null | undefined>(undefined);

/** The draft of `contentType` open in the panel, if any. */
export const useSidePanelDraftOf = (contentType: string): ISidePanelDraft | null => {
  const currentDraft = useAtomValue(sidePanelDraftState);
  const scopedDraft = useContext(SidePanelDraftContext);
  const draft = scopedDraft === undefined ? currentDraft : scopedDraft;

  return draft?.contentType === contentType ? draft : null;
};

/** The defaults of the draft of `contentType` open in the panel, if any. */
export const useSidePanelDraft = (contentType: string): DraftDefaults =>
  useSidePanelDraftOf(contentType)?.defaults ?? {};

/** The defaults of a new customer or company: a lead in a stage, or a customer. */
export const useContactDraft = (contentType: 'core:customer' | 'core:company') =>
  ContactDraft.safeParse(useSidePanelDraft(contentType)).data ?? {};

/** A fresh id so two drafts of one type never share a stack entry. */
const draftId = () => Math.random().toString(36).slice(2, 12);

/** The panel's latest route, for actions that keep their identity across renders. */
const useLatestPanel = (now: PanelNow) => {
  const latest = useRef(now);

  useLayoutEffect(() => {
    latest.current = now;
  });

  return {
    latest,
    setTab: useCallback((nextTab: string) => setTabIn(latest.current, nextTab), []),
    replaceRecord: useCallback(
      (previous: TRelationEntity, next: TRelationEntity) =>
        replaceRecordIn(latest.current, previous, next),
      [],
    ),
    dismissPath: useCallback((targetPath: string) => dismissPathIn(latest.current, targetPath), []),
  };
};

/**
 * `useSidePanel().openRecord(entity)` for list rows and board cards. It follows no route, so a
 * list's rows don't render again each time the panel or the page's URL changes.
 */
export const useOpenPanelRecord = () => {
  const navigator = useContext(SidePanelNavigatorContext);
  const open = useContext(PanelOpenRecordContext);

  if (navigator) return (entity: TRelationEntity) => navigator.openRecord(entity);

  if (!open) throw new Error('useOpenPanelRecord must be used within a PanelRecordOpener.');

  return open;
};

/**
 * Opens, closes and navigates the side panel from anywhere:
 * `openRecord({ contentType: 'core:customer', contentId })`. Inside a record
 * shown on its own page, records open there instead.
 */
export const useSidePanel = () => {
  const navigator = useContext(SidePanelNavigatorContext);
  const sourcePath = useContext(SidePanelRecordPathContext);
  const { path, history, tab, navigate } = usePanelRoute(sourcePath);
  const { latest, ...stable } = useLatestPanel({ path, history, navigate, navigator, sourcePath });
  const setSession = useSetAtom(sidePanelSessionState);
  const setDraft = useSetAtom(sidePanelDraftState);
  const record = useMemo(() => parseSidePanelRecord(path), [path]);

  // The open actions read the route at call time, so they keep one identity and the
  // table cells that only open records skip rendering when the panel changes.
  const openPath = (nextPath: string, options?: IOpenRecordOptions) =>
    openPathIn(latest.current, nextPath, options, () =>
      setSession({ path: nextPath, from: latest.current.path }),
    );

  /** Opens a record; a repeated top-level draft starts a fresh session. */
  const openRecord = (entity: TRelationEntity, options?: IOpenRecordOptions) => {
    const now = latest.current;
    const nextPath = getSidePanelRecordPath(entity);

    if (nextPath !== now.path || entity.contentId !== NEW_RECORD_ID) {
      openPath(nextPath, options);

      return;
    }

    if (!options?.stack && !options?.replace) {
      setSession({ path: nextPath, from: now.path });
      now.navigate(nextPath, [], false, '');
    }
  };

  /** Discards draft defaults and clears the panel route and history. */
  const close = () => {
    setDraft(null);
    navigate(null, []);
  };

  /** Opens a draft of `contentType` starting with `defaults`; Save hands its id to `onCreated`. */
  const openNewRecord = (
    contentType: string,
    defaults: DraftDefaults = {},
    options?: IOpenRecordOptions,
    onCreated?: (id: string) => void,
  ) => {
    setDraft({ contentType, defaults, onCreated });

    const entity = { contentType, contentId: NEW_RECORD_ID };
    const now = latest.current;

    if (now.navigator) now.navigator.openRecord(entity, options);
    else openPath(`${getSidePanelRecordPath(entity)}/${draftId()}`, options);
  };

  const panel = {
    open: Boolean(path),
    path,
    history,
    record,
    tab,
    ...stable,
    openPath,
    openRecord,
    openNewRecord,
    canGoBack: history.length > 0,
    // Returns to the last retained panel route without changing the page route.
    back: () => {
      const previous = history.at(-1);

      if (previous) navigate(previous, history.slice(0, -1));
    },
    /** Returns to the record at `depth` in `history`, dropping the ones opened from it. */
    backTo: (depth: number) => {
      const behind = history[depth];

      if (behind) navigate(behind, history.slice(0, depth));
    },
    close,
    toggle: () => (path ? close() : openPath(SIDE_PANEL_ROOT_PATH)),
  };

  if (!navigator) return panel;

  return {
    ...panel,
    // The app-wide panel's stack isn't behind a record shown elsewhere.
    history: [],
    record: navigator.record,
    tab: navigator.tab,
    setTab: navigator.setTab,
    openRecord: navigator.openRecord,
    canGoBack: navigator.canGoBack,
    back: navigator.back,
    close: navigator.close,
  };
};

import type { Icon } from '@tabler/icons-react';
import type { UseQueryOptions } from '@tanstack/react-query';
import type { TRelatedRecords } from 'erxes-ui';
import type { ReactNode } from 'react';

export interface IRecordSidePanelTab {
  value: string;
  label: string;
  icon: Icon;
  content: ReactNode;
  /** A plugin's relation tab: the member drags it into place. Core's own tabs stay put. */
  sortable?: boolean;
}

/** A plugin's list of its own records on this one: a line of Related, and a tab once opened. */
export interface IRecordRelation extends IRecordSidePanelTab {
  /** Its count and latest records, read by the line; none shows only the name. */
  related?: () => UseQueryOptions<TRelatedRecords, Error, TRelatedRecords>;
  /** What the line's "+" opens a draft of; none or null has no "+". */
  draft?: () => { contentType: string; defaults?: Record<string, unknown> } | null;
}

export type RecordSidePanelResizeHandleProps = {
  width: number;
  maxWidth: number;
  onWidthChange: (width: number) => void;
};

export type RecordSidePanelRootProps = {
  className?: string;
  id?: string;
  label?: string;
  // Kept mounted while closed, like the assistant's running chats.
  hidden?: boolean;
  width?: number;
  // Larger surfaces can opt in without widening record panels.
  maxWidth?: number;
  // Makes the panel resizable from its left edge.
  onWidthChange?: (width: number) => void;
  expanded?: boolean;
  expandedMode?: 'viewport' | 'page';
  onExpandedChange?: (expanded: boolean) => void;
  expandable?: boolean;
  children: ReactNode;
};

export type RecordSidePanelHeaderProps = {
  className?: string;
  // Shown when the panel came here from another record.
  onBack?: () => void;
  avatar?: ReactNode;
  title: ReactNode;
  /** `title` is the panel's heading (`h2`); false when it holds controls, as the assistant's tabs. */
  heading?: boolean;
  // The record's own actions (e.g. a "more" menu), before expand and close.
  actions?: ReactNode;
  onExpand?: () => void;
  // Page-owned portals can supply expansion without inheriting the host context.
  expanded?: boolean;
  // Without it there is no close button: a record's own page has nothing to
  // close back to.
  onClose?: () => void;
};

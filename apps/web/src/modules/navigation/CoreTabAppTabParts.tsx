import type { DraggableSyntheticListeners } from '@dnd-kit/core';
import {
  IconArrowBarToDown,
  IconArrowBarToRight,
  IconGripVertical,
  IconX,
} from '@tabler/icons-react';
import { cn, ContextMenu } from 'erxes-ui';
import type { KeyboardEvent, MouseEvent, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { NavApp } from './apps';
import { useCoreTabVertical } from './coreTabSide';

/** The app's icon; on hover it turns into a grip, as tabs can be dragged. */
export const TabIcon = ({
  icon: Icon,
  active,
  dragging,
}: {
  icon: NavApp['icon'];
  active: boolean;
  dragging: boolean;
}) => (
  <span className="relative size-4 shrink-0">
    <Icon
      className={cn(
        'size-4 text-muted-foreground transition-opacity group-hover/tab:opacity-0',
        active && 'text-primary-text',
        dragging && 'opacity-0',
      )}
    />
    <IconGripVertical
      aria-hidden
      className={cn(
        'absolute inset-0 size-4 text-muted-foreground opacity-0 transition-opacity group-hover/tab:opacity-100',
        dragging && 'opacity-100',
      )}
    />
  </span>
);

/**
 * ×, shown on the active tab and on hover; it never starts a drag. Pointer only, so it is
 * not a control nested in role="tab": Delete and the context menu close the focused tab.
 */
export const TabCloseButton = ({
  label,
  active,
  onClose,
}: {
  label: string;
  active: boolean;
  onClose: () => void;
}) => (
  <span
    aria-hidden
    title={label}
    className={cn(
      'inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 transition hover:bg-accent hover:text-foreground group-focus-within/tab:opacity-100 group-hover/tab:opacity-100',
      active ? 'opacity-100' : 'max-sm:hidden',
    )}
    onClick={(event) => {
      event.stopPropagation();
      onClose();
    }}
    onPointerDown={(event) => event.stopPropagation()}
  >
    <IconX className="size-3" />
  </span>
);

export interface TabMenuActions {
  canCloseOthers: boolean;
  canCloseToRight: boolean;
  onCloseOthers: () => void;
  onCloseToRight: () => void;
}

/** Right click: close this tab, the others, or those after it (to its right, or below in a rail). */
export const TabMenu = ({
  closeLabel,
  onClose,
  canCloseOthers,
  canCloseToRight,
  onCloseOthers,
  onCloseToRight,
}: TabMenuActions & { closeLabel: string; onClose: () => void }) => {
  const { t } = useTranslation('common', { keyPrefix: 'navigation' });
  const vertical = useCoreTabVertical();

  return (
    <ContextMenu.Content>
      <ContextMenu.Item onClick={onClose}>
        <IconX />
        {closeLabel}
      </ContextMenu.Item>
      <ContextMenu.Item disabled={!canCloseOthers} onClick={onCloseOthers}>
        <IconX />
        {t('close-other-tabs', 'Close other tabs')}
      </ContextMenu.Item>
      <ContextMenu.Item disabled={!canCloseToRight} onClick={onCloseToRight}>
        {vertical ? <IconArrowBarToDown /> : <IconArrowBarToRight />}
        {vertical
          ? t('close-tabs-below', 'Close tabs below')
          : t('close-tabs-to-right', 'Close tabs to the right')}
      </ContextMenu.Item>
    </ContextMenu.Content>
  );
};

/** Enter or Space opens the tab, Delete closes it (the keyboard's ×, as in the ARIA tabs pattern). */
export const handleTabKey = (
  event: KeyboardEvent<HTMLDivElement>,
  actions: {
    onSelect: () => void;
    onClose: () => void;
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  },
) => {
  if (event.target !== event.currentTarget) return;

  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    actions.onSelect();
  } else if (event.key === 'Delete') {
    event.preventDefault();
    actions.onClose();
  } else actions.onKeyDown(event);
};

/** Middle click closes the tab, like a browser tab, without taking focus first. */
export const middleClickToClose = (
  listeners: DraggableSyntheticListeners,
  onClose: () => void,
) => ({
  onMouseDown: (event: MouseEvent<HTMLDivElement>) => {
    if (event.button === 1) {
      event.preventDefault();

      return;
    }

    listeners?.onMouseDown?.(event);
  },
  onAuxClick: (event: MouseEvent<HTMLDivElement>) => {
    if (event.button === 1) {
      event.preventDefault();
      onClose();
    }
  },
});

/** Arrow keys along the bar move between tabs, Home/End jump to the ends. */
export const focusTabByKey = (
  list: RefObject<HTMLDivElement | null>,
  event: KeyboardEvent<HTMLDivElement>,
  { index, count, vertical }: { index: number; count: number; vertical: boolean },
) => {
  const targets: Record<string, number> = {
    [vertical ? 'ArrowUp' : 'ArrowLeft']: index - 1,
    [vertical ? 'ArrowDown' : 'ArrowRight']: index + 1,
    Home: 0,
    End: count - 1,
  };

  const next = targets[event.key];

  if (next === undefined || next < 0 || next >= count) return;

  event.preventDefault();
  list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
};

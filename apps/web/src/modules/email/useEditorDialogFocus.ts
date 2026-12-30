import { type RefObject, useEffect, useRef } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';

const NESTED_OVERLAY =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-mly-slash-command-list], [data-radix-popper-content-wrapper]';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

const isShown = (node: Element) => {
  if (node.closest('[hidden], [inert]')) return false;

  if (typeof node.checkVisibility === 'function') return node.checkVisibility();

  const style = getComputedStyle(node);

  return style.display !== 'none' && style.visibility !== 'hidden';
};

const hasNestedOverlay = (self: HTMLDivElement | null) =>
  [...document.querySelectorAll(NESTED_OVERLAY)].some((node) => node !== self && isShown(node));

const visibleFocusables = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.tabIndex >= 0 && isShown(element),
  );

/**
 * Manages focus entry, Tab containment and focus restoration for the expanded
 * email editor dialog without interfering with portaled menus or pickers.
 */
export const useEditorDialogFocus = (
  expanded: boolean,
  container: RefObject<HTMLDivElement | null>,
  collapseButton: RefObject<HTMLButtonElement | null>,
  expandButton: RefObject<HTMLButtonElement | null>,
  onCollapse: () => void,
) => {
  const wasExpanded = useRef(false);

  useHotkeys(
    'escape',
    (event) => {
      event.stopPropagation();
      onCollapse();
    },
    {
      enabled: expanded,
      preventDefault: true,
      useKey: true,
      enableOnFormTags: true,
      enableOnContentEditable: true,
      ignoreEventWhen: (event) => event.defaultPrevented || hasNestedOverlay(container.current),
    },
  );

  useHotkeys(
    'tab, shift+tab',
    (event) => {
      const dialog = container.current;

      if (!dialog) return;

      const focusables = visibleFocusables(dialog);

      if (!focusables.length) {
        event.preventDefault();
        dialog.focus();

        return;
      }

      const first = focusables[0];
      const last = focusables.at(-1);
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || active === dialog || !dialog.contains(active)) {
          event.preventDefault();
          last?.focus();
        }

        return;
      }

      if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first?.focus();
      }
    },
    {
      enabled: expanded,
      preventDefault: false,
      useKey: true,
      enableOnFormTags: true,
      enableOnContentEditable: true,
      ignoreEventWhen: (event) => event.defaultPrevented || hasNestedOverlay(container.current),
    },
  );

  useEffect(() => {
    if (expanded) {
      wasExpanded.current = true;
      (collapseButton.current ?? container.current)?.focus();

      return;
    }

    if (!wasExpanded.current) return;

    wasExpanded.current = false;
    expandButton.current?.focus();
  }, [expanded, collapseButton, expandButton, container]);
};

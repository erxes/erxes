import { useCallback, useLayoutEffect, useRef, useState } from 'react';

// Tab bar layout, in px: the gap between triggers, the "+N More" button, and
// a tab's width before it was ever shown.
const TAB_GAP = 4;
const MORE_BUTTON_WIDTH = 96;
const TAB_FALLBACK_WIDTH = 104;

/** A tab around its label: 12 px of padding at each end, and its icon with the gap after it. */
const TAB_CHROME = 46;

/** What a compact tab saves: its icon with the gap after it, and 4 px of padding at each end. */
const COMPACT_SAVING = 30;

/**
 * How many of the tabs (their widths with icons, in order) fit `available` px, leaving room
 * for the More button when some tabs don't fit or `moreTabs` are hidden anyway. `compact`:
 * they don't all fit with their icons, so the tabs go without to show as many as they can.
 */
export const fitTabs = (widths: number[], available: number, moreTabs: boolean) => {
  const total = widths.reduce((sum, width) => sum + width, 0) + TAB_GAP * (widths.length - 1);

  if (!moreTabs && total <= available) return { count: widths.length, compact: false };

  if (!moreTabs && total - COMPACT_SAVING * widths.length <= available) {
    return { count: widths.length, compact: true };
  }

  const budget = available - MORE_BUTTON_WIDTH;
  let used = 0;
  let count = 0;

  for (const width of widths) {
    const next = used + (count ? TAB_GAP : 0) + width - COMPACT_SAVING;

    if (next > budget) break;
    used = next;
    count += 1;
  }

  return { count: Math.max(1, count), compact: true };
};

const TAB_LABEL = ':scope > span';

const innerWidth = (element: HTMLElement) => {
  const style = getComputedStyle(element);

  return (
    element.clientWidth -
    (parseFloat(style.paddingLeft) || 0) -
    (parseFloat(style.paddingRight) || 0)
  );
};

/**
 * A trigger's width with its icon, whichever way it is drawn now. Read off its label, as the
 * trigger's own padding animates between the two.
 */
const fullWidth = (trigger: HTMLElement) =>
  (trigger.querySelector<HTMLElement>(TAB_LABEL)?.offsetWidth ?? 0) + TAB_CHROME;

/** Has the observer report when a tab's label changes size. */
const watchLabels = (bar: HTMLElement, resized: ResizeObserver) => {
  bar
    .querySelectorAll('[data-panel-tab]')
    .forEach((trigger) =>
      trigger.querySelectorAll(TAB_LABEL).forEach((label) => resized.observe(label)),
    );
};

/**
 * Measures the tab bar and its triggers: how many of the first `visibleCount` tabs fit
 * beside the More button, and whether they go without their icons to do so. Re-measures when
 * the bar or a label resizes (its translation or the font came late) and when triggers come and
 * go; each tab's last width is kept.
 */
export const useTabFit = ({
  tabValues,
  visibleCount,
}: {
  /** The tabs in the bar, in order. */
  tabValues: string[];
  visibleCount: number;
}) => {
  const barRef = useRef<HTMLDivElement>(null);
  const tabWidths = useRef(new Map<string, number>());
  const [fit, setFit] = useState({ count: visibleCount, compact: false });
  const valuesKey = tabValues.join('\n');

  const measure = useCallback(() => {
    const bar = barRef.current;

    // A hidden panel (an entry below the top of the record stack) measures
    // 0px; keep the last real widths until it is shown again.
    if (!bar || bar.clientWidth === 0) return;

    bar.querySelectorAll<HTMLElement>('[data-panel-tab]').forEach((trigger) => {
      if (trigger.offsetWidth > 0) {
        tabWidths.current.set(trigger.dataset.panelTab ?? '', fullWidth(trigger));
      }
    });

    const values = valuesKey ? valuesKey.split('\n') : [];

    const widths = values
      .slice(0, visibleCount)
      .map((value) => tabWidths.current.get(value) ?? TAB_FALLBACK_WIDTH);

    const next = fitTabs(widths, innerWidth(bar), values.length > visibleCount);

    setFit((current) =>
      current.count === next.count && current.compact === next.compact ? current : next,
    );
  }, [valuesKey, visibleCount]);

  useLayoutEffect(() => {
    const bar = barRef.current;

    measure();

    if (!bar || typeof ResizeObserver === 'undefined') return undefined;

    let frame = 0;

    // Measured in the next frame, outside the observer callback.
    const resized = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });

    // Tabs shown for the first time are measured once drawn; their real width then settles the
    // count (a label is as wide with an icon as without, so it converges).
    const redrawn = new MutationObserver(() => {
      measure();
      watchLabels(bar, resized);
    });

    resized.observe(bar);
    watchLabels(bar, resized);
    redrawn.observe(bar, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      redrawn.disconnect();
    };
  }, [measure]);

  return { barRef, fitCount: Math.min(visibleCount, fit.count), compact: fit.compact };
};

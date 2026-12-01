import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  getDaysInMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { useDebouncedCallback } from 'use-debounce';
import type { TimelineWindow, TimelineScale } from './timelineWindow';

export interface TimelinePeriod {
  start: Date;
  end: Date;
}

const planningWindow = (
  date: Date,
  scale: Exclude<TimelineScale, 'fit'>,
): TimelineWindow => ({
  start:
    scale === 'months'
      ? startOfMonth(date)
      : scale === 'weeks'
        ? startOfWeek(date, { weekStartsOn: 1 })
        : startOfDay(date),
  dayCount:
    scale === 'months' ? getDaysInMonth(date) : scale === 'weeks' ? 28 : 7,
  scale,
});

const samePeriod = (a: TimelinePeriod, b: TimelinePeriod) =>
  +a.start === +b.start && +a.end === +b.end;

// A CSS pixel can contain the tail of the previous day after scrolling or resizing.
const dayAtPixel = (pixel: number, dayWidth: number) => {
  const day = pixel / dayWidth;
  const nearest = Math.round(day);
  return Math.abs(pixel - nearest * dayWidth) <= 0.5 ? nearest : day;
};

const visiblePeriod = (
  origin: Date,
  left: number,
  width: number,
  dayWidth: number,
): TimelinePeriod => {
  return {
    start: addDays(origin, Math.floor(dayAtPixel(left, dayWidth))),
    end: addDays(origin, Math.ceil(dayAtPixel(left + width, dayWidth)) - 1),
  };
};

const BUFFER = 2;

export const useTimelineWindow = (
  viewport: RefObject<HTMLDivElement>,
  chartViewportWidth: number,
) => {
  const [view, setView] = useState(() => planningWindow(new Date(), 'weeks'));
  const [shift, setShift] = useState(0);
  const window = useMemo(
    () => ({
      ...view,
      start: addDays(view.start, (shift - BUFFER) * view.dayCount),
      dayCount: view.dayCount * (2 * BUFFER + 1),
    }),
    [view, shift],
  );
  const dayWidth = chartViewportWidth / view.dayCount;
  const [period, setPeriod] = useState(() => ({
    start: view.start,
    end: addDays(view.start, view.dayCount - 1),
  }));
  const [settled, setSettled] = useState(period);
  const settle = useDebouncedCallback(setSettled, 150);
  const draggingScrollbar = useRef(false);
  const layout = useRef<{
    view: TimelineWindow;
    start: Date;
    dayWidth: number;
    left: number;
    viewportWidth: number;
  }>();

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const prev = layout.current;
    const navigating = prev?.view !== view;
    // Convert the previous pixel offset into calendar days, including the
    // fractional leading day. Restore it before paint on prepend or resize.
    const previousDay =
      prev?.dayWidth === dayWidth
        ? element.scrollLeft / dayWidth
        : prev
          ? dayAtPixel(prev.left, prev.dayWidth)
          : 0;
    element.scrollLeft =
      prev && !navigating
        ? (previousDay + differenceInCalendarDays(prev.start, window.start)) *
          dayWidth
        : BUFFER * chartViewportWidth;
    const left = element.scrollLeft;
    layout.current = {
      view,
      start: window.start,
      dayWidth,
      left,
      viewportWidth: element.clientWidth,
    };
    const next = visiblePeriod(
      window.start,
      left,
      chartViewportWidth,
      dayWidth,
    );
    setPeriod((old) => (samePeriod(old, next) ? old : next));
    if (navigating) {
      settle.cancel();
      setSettled(next);
    } else if (!draggingScrollbar.current) {
      settle(next);
    }
  }, [viewport, view, window.start, dayWidth, chartViewportWidth, settle]);

  const extendAtEdge = (left: number) => {
    if (left < chartViewportWidth / 2) setShift(shift - BUFFER);
    else if (left > (2 * BUFFER - 0.5) * chartViewportWidth)
      setShift(shift + BUFFER);
  };
  const onScroll = () => {
    const element = viewport.current;
    const previous = layout.current;
    // Widening the viewport may clamp scrollLeft against the old canvas before
    // ResizeObserver commits the new geometry. Keep the last user anchor.
    if (
      !element ||
      !previous ||
      element.clientWidth !== previous.viewportWidth ||
      previous.left === element.scrollLeft
    )
      return;
    const left = element.scrollLeft;
    previous.left = left;
    const next = visiblePeriod(
      window.start,
      left,
      chartViewportWidth,
      dayWidth,
    );
    setPeriod((old) => (samePeriod(old, next) ? old : next));
    if (!draggingScrollbar.current) {
      settle(next);
      extendAtEdge(left);
    }
  };

  const navigate = (next: TimelineWindow) => {
    setShift(0);
    setView(next);
  };
  const showDate = (date: Date) =>
    navigate(planningWindow(date, view.scale === 'fit' ? 'weeks' : view.scale));
  const step = (direction: 1 | -1) => {
    if (view.scale === 'months') {
      const start = addMonths(period.start, direction);
      navigate({ scale: 'months', start, dayCount: getDaysInMonth(start) });
      return;
    }
    const days =
      view.scale === 'days' ? 1 : view.scale === 'weeks' ? 7 : view.dayCount;
    navigate({ ...view, start: addDays(period.start, direction * days) });
  };
  return {
    window,
    period,
    settled,
    dayWidth,
    onScroll,
    onScrollbarGrab: () => {
      draggingScrollbar.current = true;
      settle.cancel();
    },
    onScrollbarRelease: () => {
      if (!draggingScrollbar.current) return;
      draggingScrollbar.current = false;
      if (!viewport.current) return;
      const left = viewport.current.scrollLeft;
      settle(visiblePeriod(window.start, left, chartViewportWidth, dayWidth));
      extendAtEdge(left);
    },
    navigate,
    step,
    showDate,
    onMonth: (date: Date) =>
      navigate({
        ...planningWindow(date, view.scale === 'fit' ? 'weeks' : view.scale),
        start: startOfMonth(date),
      }),
    onScale: (scale: Exclude<TimelineScale, 'fit'>) =>
      navigate(planningWindow(period.start, scale)),
  };
};

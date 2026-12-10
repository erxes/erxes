import { useAtomValue, useSetAtom } from 'jotai';
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useLocation } from 'react-router-dom';
import { assistantOpenState, assistantTuckedState } from './assistantState';
import { isPath, isPressable, targetOf, type TourStep, underPanel } from './pageMap';
import type { Box } from './targetBoxes';
import type { Size } from './tourPlacement';

const WAIT_MS = 5000;

const POLL_MS = 200;

const onResize = (changed: () => void) => {
  window.addEventListener('resize', changed);

  return () => window.removeEventListener('resize', changed);
};

export const useViewport = (): Size => ({
  width: useSyncExternalStore(onResize, () => window.innerWidth),
  height: useSyncExternalStore(onResize, () => window.innerHeight),
});

const poll = (check: () => void) => {
  const timer = window.setInterval(check, POLL_MS);

  return () => window.clearInterval(timer);
};

export const useStepTarget = (step: TourStep | undefined) => {
  const { pathname } = useLocation();
  const [late, setLate] = useState<{ step: TourStep | undefined; pathname: string } | null>(null);

  const element = useSyncExternalStore(poll, () =>
    step && isPath(step.path, pathname) ? (targetOf(step) ?? null) : null,
  );

  const found = element !== null;

  useEffect(() => {
    if (found) return undefined;

    const timer = window.setTimeout(() => setLate({ step, pathname }), WAIT_MS);

    return () => {
      window.clearTimeout(timer);
      setLate(null);
    };
  }, [step, pathname, found]);

  const missing = !found && late !== null && late.step === step && late.pathname === pathname;

  return { element, missing };
};

export const useClickToAdvance = (
  element: Element | null,
  waits: boolean,
  onPress: (element: Element) => void,
) => {
  const press = useEffectEvent(onPress);

  useEffect(() => {
    if (!element || !waits) return undefined;

    const pressed = () => press(element);

    element.addEventListener('click', pressed);

    return () => element.removeEventListener('click', pressed);
  }, [element, waits]);
};

const ownsKey = (event: KeyboardEvent) =>
  event.defaultPrevented ||
  event.repeat ||
  (event.key === 'Enter' && event.target instanceof Element && isPressable(event.target));

export const useTourKeys = ({
  next,
  back,
  end,
}: {
  next: (() => void) | undefined;
  back: (() => void) | undefined;
  end: () => void;
}) => {
  useHotkeys('escape', end, { enableOnFormTags: true, enableOnContentEditable: true });
  useHotkeys('enter, arrowright', () => next?.(), {
    enabled: Boolean(next),
    ignoreEventWhen: ownsKey,
  });
  useHotkeys('arrowleft', () => back?.(), { enabled: Boolean(back), ignoreEventWhen: ownsKey });
};

export const useTuckedPanel = (element: Element | null, box: Box | undefined) => {
  const open = useAtomValue(assistantOpenState);
  const setTucked = useSetAtom(assistantTuckedState);

  useEffect(() => {
    if (open && underPanel(box ? element : null)) setTucked(true);
  }, [open, element, box, setTucked]);

  useEffect(() => () => setTucked(false), [setTucked]);
};

export const useTourFocus = (
  element: Element | null,
  step: TourStep | undefined,
  button: RefObject<HTMLButtonElement | null>,
) => {
  useEffect(() => {
    if (!element || !step) return;

    if (button.current) button.current.focus({ preventScroll: true });
    else if (element instanceof HTMLElement)
      element.focus({ preventScroll: true, focusVisible: false });
  }, [element, step, button]);
};

export const useCardSize = (initial: Size) => {
  const [size, setSize] = useState(initial);
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    const node = card.current;

    if (!node) return undefined;

    const observer = new ResizeObserver(() =>
      setSize({ width: node.offsetWidth, height: node.offsetHeight }),
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  return { card, size };
};

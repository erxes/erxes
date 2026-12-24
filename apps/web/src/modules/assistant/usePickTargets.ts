import { useEffect, useEffectEvent, useState } from 'react';

/** The open page and its side panel. The top bar and its menus keep working while selecting. */
export const PICK_AREA = '[data-pick-area]';

const pickable = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return null;

  const area = target.closest(PICK_AREA);

  if (!area || target === area) return null;

  let element: Element = target;

  while (element.parentElement && element.parentElement !== area) {
    const { width, height } = element.getBoundingClientRect();

    if (width >= 48 && height >= 24) break;

    element = element.parentElement;
  }

  return element;
};

const swallow = (event: Event) => {
  event.preventDefault();
  event.stopPropagation();
};

const block = (event: Event) => {
  if (pickable(event.target)) swallow(event);
};

export const usePickTargets = (selecting: boolean, onPick: (element: Element) => void) => {
  const [target, setTarget] = useState<Element | null>(null);
  const pick = useEffectEvent(onPick);

  useEffect(() => {
    if (!selecting) return undefined;

    const hover = (event: PointerEvent) => setTarget(pickable(event.target));
    const reset = () => setTarget(null);

    const choose = (event: MouseEvent) => {
      const element = pickable(event.target);

      if (!element) return;
      swallow(event);
      pick(element);
    };

    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    document.addEventListener('pointermove', hover, options);
    document.addEventListener('pointerdown', block, options);
    document.addEventListener('mousedown', block, options);
    document.addEventListener('click', choose, options);
    document.addEventListener('scroll', reset, options);
    document.addEventListener('pointerleave', reset, options);
    document.documentElement.classList.add('cursor-crosshair');

    return () => {
      controller.abort();
      document.documentElement.classList.remove('cursor-crosshair');
    };
  }, [selecting]);

  return selecting && target?.isConnected ? target : null;
};

import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';

const MAX_STEP = 0.064;
const FRAME_MS = 34;

type Listener = (step: number) => void;

const listeners = new Set<Listener>();

const loop = { handle: 0, last: 0 };

/** The one timer every moving avatar shares. The browser stops it while the tab is hidden. */
const tick = (ms: number) => {
  loop.handle = requestAnimationFrame(tick);

  if (ms - loop.last < FRAME_MS) return;

  const step = Math.min((ms - loop.last) / 1000, MAX_STEP);

  loop.last = ms;

  for (const listener of listeners) listener(step);
};

/** Calls `listener` about 30 times a second, until `stopFrames`. */
export const startFrames = (listener: Listener) => {
  listeners.add(listener);

  if (loop.handle === 0) loop.handle = requestAnimationFrame(tick);
};

export const stopFrames = (listener: Listener) => {
  listeners.delete(listener);

  if (listeners.size === 0) {
    cancelAnimationFrame(loop.handle);
    loop.handle = 0;
  }
};

/** Calls `onFrame` about 30 times a second while `target` is on screen, counting from `from`. */
export const useFrameLoop = (
  target: RefObject<Element | null>,
  from: number,
  onFrame: (seconds: number) => void,
) => {
  const clock = useRef(from);

  const frame = useEffectEvent((step: number) => {
    clock.current += step;
    onFrame(clock.current);
  });

  useEffect(() => {
    const listener = (step: number) => frame(step);

    const observer = new IntersectionObserver((entries) => {
      if (entries.at(-1)?.isIntersecting) startFrames(listener);
      else stopFrames(listener);
    });

    if (target.current) observer.observe(target.current);

    return () => {
      observer.disconnect();
      stopFrames(listener);
    };
  }, [target]);

  return clock;
};

interface Attention {
  point: { x: number; y: number } | null;
  /** How many edits the member has typed. */
  edits: number;
}

/** Where a following avatar looks: at the pointer, or at the text while the member types it. */
export const useAttention = (enabled: boolean) => {
  const attention = useRef<Attention>({ point: null, edits: 0 });

  useEffect(() => {
    if (!enabled) return;

    const lookAt = (point: Attention['point'], typed = 0) => {
      attention.current = { point, edits: attention.current.edits + typed };
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') lookAt({ x: event.clientX, y: event.clientY });
    };

    const onInput = ({ target }: Event) => {
      if (!(target instanceof Element)) return;

      const box = target.getBoundingClientRect();

      lookAt({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, 1);
    };

    const onLeave = () => lookAt(null);

    window.addEventListener('pointermove', onMove);
    document.addEventListener('input', onInput);
    document.addEventListener('pointerleave', onLeave);

    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('input', onInput);
      document.removeEventListener('pointerleave', onLeave);
      lookAt(null);
    };
  }, [enabled]);

  return attention;
};

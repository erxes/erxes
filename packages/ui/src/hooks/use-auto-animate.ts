import type { AnimationController } from '@formkit/auto-animate';
import { useCallback } from 'react';

/**
 * A ref for a list whose items slide as they come, go or move, over `duration` milliseconds.
 * The library loads when the list first renders: erxes-ui is one chunk that every route loads,
 * and until then, or if it can't load, the items just appear.
 */
export const useAutoAnimate = (duration = 250) =>
  useCallback(
    (list: HTMLElement | null) => {
      if (!list) return undefined;

      let controller: AnimationController | undefined;
      let gone = false;

      const start = async () => {
        const { default: autoAnimate } = await import('@formkit/auto-animate');

        if (!gone) controller = autoAnimate(list, { duration });
      };

      start().catch(() => undefined);

      return () => {
        gone = true;
        controller?.destroy?.();
      };
    },
    [duration],
  );

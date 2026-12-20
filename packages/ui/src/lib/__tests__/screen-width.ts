/**
 * Answers the page's `max-width` and `min-width` media queries as a screen `width` pixels wide,
 * for a test under happy-dom, whose own `matchMedia` ignores the width a test sets. `resize`
 * changes the width and tells every query's listeners, as a browser does when its window is
 * resized; `restore` puts the real `matchMedia` back.
 */
export const resizableScreen = (width: number) => {
  const real = window.matchMedia;
  const listeners = new Set<() => void>();
  let current = width;

  const matchMedia = (query: string) => {
    const max = /max-width:\s*(\d+)px/u.exec(query)?.[1];
    const min = /min-width:\s*(\d+)px/u.exec(query)?.[1];

    return {
      matches:
        (max === undefined || current <= Number(max)) &&
        (min === undefined || current >= Number(min)),
      media: query,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    };
  };

  Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMedia });

  return {
    resize: (next: number) => {
      current = next;

      for (const listener of listeners) listener();
    },
    restore: () => {
      Object.defineProperty(window, 'matchMedia', { configurable: true, value: real });
    },
  };
};

/** A screen `width` pixels wide, as `resizableScreen` answers it; returns what restores it. */
export const onScreenWidth = (width: number) => resizableScreen(width).restore;

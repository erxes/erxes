/**
 * Answers the page's `max-width` and `min-width` media queries as a screen `width` pixels wide,
 * for a test under happy-dom, whose own `matchMedia` ignores the width a test sets. Returns what
 * puts the real `matchMedia` back.
 */
export const onScreenWidth = (width: number) => {
  const real = window.matchMedia;

  const matchMedia = (query: string) => {
    const max = /max-width:\s*(\d+)px/u.exec(query)?.[1];
    const min = /min-width:\s*(\d+)px/u.exec(query)?.[1];

    return {
      matches:
        (max === undefined || width <= Number(max)) && (min === undefined || width >= Number(min)),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
  };

  Object.defineProperty(window, 'matchMedia', { configurable: true, value: matchMedia });

  return () => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: real });
  };
};

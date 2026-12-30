import { useLayoutEffect, useRef, useState } from 'react';

/** A page this wide, in px, has Detail in a column beside the other tabs. */
const SPLIT_WIDTH = 768;

/**
 * Whether a record's page has the room for two columns, measured: the app's sidebar and a panel
 * beside the page take theirs. The side panel and a phone have one.
 */
export const useRecordSplit = (page: boolean) => {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);

  useLayoutEffect(() => {
    const element = ref.current;

    if (!page || !element) return undefined;

    const measure = () => {
      // Hidden, or not laid out yet.
      if (element.offsetWidth > 0) setWide(element.offsetWidth >= SPLIT_WIDTH);
    };

    measure();

    const resized = new ResizeObserver(measure);

    resized.observe(element);

    return () => resized.disconnect();
  }, [page]);

  return { ref, split: page && wide } as const;
};

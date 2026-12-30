import { useLayoutEffect, useRef, useState } from 'react';

/** A page this wide has Detail beside the other tabs, and this wide Related beside those. */
const TWO_COLUMNS = 768;
const THREE_COLUMNS = 1200;

export type RecordColumns = 1 | 2 | 3;

export const columnsFor = (width: number): RecordColumns => {
  if (width >= THREE_COLUMNS) return 3;

  return width >= TWO_COLUMNS ? 2 : 1;
};

/**
 * How many columns a record's page has the room for, measured: the app's sidebar and a panel
 * beside the page take theirs. The side panel and a phone have one.
 */
export const useRecordColumns = (page: boolean) => {
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState<RecordColumns>(2);

  useLayoutEffect(() => {
    const element = ref.current;

    if (!page || !element) return undefined;

    const measure = () => {
      // Hidden, or not laid out yet.
      if (element.offsetWidth > 0) setColumns(columnsFor(element.offsetWidth));
    };

    measure();

    const resized = new ResizeObserver(measure);

    resized.observe(element);

    return () => resized.disconnect();
  }, [page]);

  return { ref, columns: page ? columns : 1 } as const;
};

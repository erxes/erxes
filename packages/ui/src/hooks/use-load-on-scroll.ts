import { useEffect, useState } from 'react';

/** The next page of a list, as an infinite query has it. */
export type NextPage = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
};

/**
 * Loads a list's next page as its end scrolls into view. Put the returned ref on an empty
 * element after the last row; it fires 200px early.
 */
export const useLoadOnScroll = (pages: NextPage | undefined) => {
  // State, not a ref object: an end that comes back, such as after an error, is watched again.
  const [node, sentinel] = useState<HTMLDivElement | null>(null);
  const { hasNextPage = false, isFetchingNextPage = false, fetchNextPage } = pages ?? {};

  useEffect(() => {
    if (!node || !hasNextPage || !fetchNextPage) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '200px' },
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, [node, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return sentinel;
};

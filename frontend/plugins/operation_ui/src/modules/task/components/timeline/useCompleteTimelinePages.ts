import { useEffect, useRef, useState } from 'react';

export const useCompleteTimelinePages = ({
  hasNextPage,
  cursor,
  loading,
  pageGeneration = 0,
  failed,
  fetchNext,
}: {
  hasNextPage: boolean;
  cursor: string | null | undefined;
  loading: boolean;
  pageGeneration?: number;
  failed: boolean;
  fetchNext: () => Promise<unknown> | undefined;
}) => {
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const lastCursor = useRef<string | null>(null);
  const fetchRef = useRef(fetchNext);
  fetchRef.current = fetchNext;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    lastCursor.current = null;
  }, [pageGeneration]);

  useEffect(() => {
    if (!hasNextPage) {
      lastCursor.current = null;
      return;
    }
    if (loading || failed || error || pending || busy.current) return;
    if (!cursor || cursor === lastCursor.current) {
      setError(true);
      return;
    }
    lastCursor.current = cursor;
    busy.current = true;
    setPending(true);
    Promise.resolve()
      .then(() => fetchRef.current())
      .catch(() => {
        if (mounted.current) setError(true);
      })
      .finally(() => {
        busy.current = false;
        if (mounted.current) setPending(false);
      });
  }, [hasNextPage, cursor, loading, failed, error, pending, pageGeneration]);

  return {
    error,
    pending,
    retry: () => {
      lastCursor.current = null;
      setError(false);
    },
  };
};

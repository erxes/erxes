import type { UseQueryResult } from '@tanstack/react-query';
import { Button, cn, Spinner } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { isApiError, messageOf } from '@erxes/core-contract/client';

/** What a failed request says, with a retry. */
export const QueryFailed = ({
  error,
  retry,
  className,
}: {
  error: Error;
  retry: () => unknown;
  className?: string;
}) => {
  const { t } = useTranslation('common', { keyPrefix: 'query-state' });

  return (
    <div
      role="alert"
      className={cn('flex flex-col items-center gap-2 p-6 text-center text-sm', className)}
    >
      <p className="text-destructive-text">{messageOf(error)}</p>
      <Button variant="outline" size="sm" onClick={() => void retry()}>
        {t('retry')}
      </Button>
    </div>
  );
};

type QueryStateProps<T> = {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  /** True when the loaded data has nothing to show. */
  isEmpty?: (data: T) => boolean;
  /** Shown when `isEmpty` says so. */
  empty?: ReactNode;
  /** Shown while loading; a spinner by default. */
  loading?: ReactNode;
  /** Where a record page goes when its record no longer exists (404). */
  gone?: string;
  className?: string;
};

/**
 * Loading, failure and empty for one query, the same way everywhere. A failed
 * request shows its error with a retry, never an empty list.
 */
export const QueryState = <T,>({
  query,
  children,
  isEmpty,
  empty,
  loading,
  gone,
  className,
}: QueryStateProps<T>) => {
  if (query.isPending) {
    return (
      loading ?? (
        <div className={cn('flex justify-center p-6', className)}>
          <Spinner />
        </div>
      )
    );
  }

  if (query.isError) {
    if (gone && isApiError(query.error, 'NOT_FOUND')) return <Navigate to={gone} replace />;

    return <QueryFailed error={query.error} retry={query.refetch} className={className} />;
  }

  if (isEmpty?.(query.data)) return empty ?? null;

  return children(query.data);
};

import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { messageOf } from '@erxes/core-contract/client';

type Lookup = {
  isError: boolean;
  error: Error | null;
  refetch: () => Promise<unknown>;
};

export const LookupFailed = ({ queries }: { queries: Lookup[] }) => {
  const { t } = useTranslation('common', { keyPrefix: 'query-state' });
  const failed = queries.filter((query) => query.isError);
  const [first] = failed;

  if (!first) return null;

  return (
    <div
      role="alert"
      className="mx-auto mb-4 flex w-full max-w-md items-center gap-2 rounded-lg border bg-background px-3 py-2 text-xs"
    >
      <span className="flex-1 text-destructive-text">{messageOf(first.error)}</span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => void Promise.all(failed.map((query) => query.refetch()))}
      >
        {t('retry')}
      </Button>
    </div>
  );
};

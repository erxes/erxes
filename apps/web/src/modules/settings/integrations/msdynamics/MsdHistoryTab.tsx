import type { MsdSyncLog } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Badge, Button, Empty, RelativeDateDisplay, Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { forwardPaging } from '~/lib/cursorList';

const LogRow = ({ log }: { log: MsdSyncLog }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });

  return (
    <li className="space-y-1 p-2">
      <div className="flex items-center gap-2">
        <Badge variant={log.failed.length ? 'warning' : 'success'}>
          {t(`action.${log.action}`, log.action)}
        </Badge>
        <span>{t(`kind.${log.kind}`, log.kind)}</span>
        <span className="text-muted-foreground">
          {t('log-done', '{{count}} done', { count: log.done })}
          {log.failed.length > 0 &&
            ` · ${t('log-failed', '{{count}} failed', { count: log.failed.length })}`}
        </span>
        <span className="truncate text-xs text-muted-foreground">{log.memberName}</span>
        <span className="ml-auto text-xs text-muted-foreground">
          <RelativeDateDisplay value={log.createdAt} render={<span />}>
            <RelativeDateDisplay.Value value={log.createdAt} />
          </RelativeDateDisplay>
        </span>
      </div>
      {log.failed.slice(0, 10).map(({ code, error }) => (
        <p key={code} className="text-xs text-destructive">
          <span className="font-mono">{code}</span>: {error}
        </p>
      ))}
    </li>
  );
};

/** 3.x's Sync History: every sync run from the check pages, newest first, with what failed. */
export const MsdHistoryTab = () => {
  const { t } = useTranslation('settings', { keyPrefix: 'integrations.msdynamics' });

  const history = useInfiniteQuery(
    orpc.msdynamics.history.infiniteOptions({ input: (page) => page, ...forwardPaging(30) }),
  );

  return (
    <div className="space-y-3">
      <QueryState
        query={history}
        isEmpty={({ pages }) => !pages[0]?.data.length}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('no-history', 'No syncs yet')}</Empty.Title>
              <Empty.Description>
                {t('no-history-description', 'Syncs run from the check pages appear here.')}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      >
        {({ pages }) => (
          <ul className="divide-y rounded-lg border text-sm">
            {pages
              .flatMap((page) => page.data)
              .map((log) => (
                <LogRow key={log.id} log={log} />
              ))}
          </ul>
        )}
      </QueryState>
      {history.hasNextPage && (
        <Button
          variant="secondary"
          className="w-full"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? <Spinner size="sm" /> : t('more', 'Show more')}
        </Button>
      )}
    </div>
  );
};

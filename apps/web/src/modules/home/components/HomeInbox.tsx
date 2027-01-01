import type { Notification } from '@erxes/core-contract';
import { IconAlertTriangle, IconArrowUpRight } from '@tabler/icons-react';
import { Button, RelativeDateDisplay } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { QueryFailed } from '~/components/QueryState';
import { useNotificationText } from '~/modules/notifications/notificationText';
import { useNotificationActions } from '~/modules/notifications/useNotifications';
import { HOME_NS } from '../i18n';
import { useEmployees } from '../useEmployees';
import { useInbox } from '../useInbox';
import { InboxRow } from './WorkRows';

/** As many rows of a section as show before the member asks for the rest. */
const SHOWN = 4;

/** An important notification, such as an automation that failed: opening it or Dismiss ends it. */
const FailureRow = ({ notification }: { notification: Notification }) => {
  const { t } = useTranslation(HOME_NS);
  const { title, body } = useNotificationText()(notification);
  const { markRead } = useNotificationActions();
  const read = () => markRead.mutate({ ids: [notification.id] });

  return (
    <li className="flex items-start gap-3 p-4">
      <span className="grid size-7 shrink-0 place-items-center text-destructive-text">
        <IconAlertTriangle aria-hidden className="size-4.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">{title}</p>
          {body && <p className="line-clamp-2 text-sm text-muted-foreground">{body}</p>}
          <p className="text-xs text-muted-foreground">
            <RelativeDateDisplay value={notification.createdAt}>
              <RelativeDateDisplay.Value value={notification.createdAt} />
            </RelativeDateDisplay>
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {notification.link?.startsWith('/') && (
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link to={notification.link} onClick={read} />}
            >
              <IconArrowUpRight />
              {t('work.open')}
            </Button>
          )}
          <Button variant="ghost" tone="muted" disabled={markRead.isPending} onClick={read}>
            {t('inbox.dismiss')}
          </Button>
        </div>
      </div>
    </li>
  );
};

const Section = ({
  label,
  rows,
  more,
}: {
  label: string;
  rows: ReactNode[];
  /** Loads the rows after these, when there are any. */
  more?: (() => void) | undefined;
}) => {
  const { t } = useTranslation(HOME_NS);
  const [all, setAll] = useState(false);
  const folded = !all && rows.length > SHOWN;

  const showMore = () => {
    setAll(true);

    if (!folded) more?.();
  };

  if (rows.length === 0) return null;

  return (
    <section aria-label={label} className="@container flex flex-col gap-2">
      <h2 className="flex items-center gap-1.5 px-4 text-sm font-medium text-muted-foreground">
        {label}
        <span className="tabular-nums">
          {rows.length}
          {more && '+'}
        </span>
      </h2>
      <ul className="ask-box divide-y divide-foreground/8 rounded-3xl">
        {all ? rows : rows.slice(0, SHOWN)}
      </ul>
      {(folded || more) && (
        <Button variant="ghost" tone="muted" className="self-center" onClick={showMore}>
          {more ? t('inbox.show-more') : t('inbox.show-all', { count: rows.length })}
        </Button>
      )}
    </section>
  );
};

/** Under the ask box: what waits for the member, then what finished. Nothing when all is dealt with. */
export const HomeInbox = () => {
  const { t } = useTranslation(HOME_NS);
  const { employees } = useEmployees();
  const { needs, failures, moreFailures, finished, waiting, error, retry } = useInbox();

  if (!error && waiting + finished.length === 0) return null;

  return (
    <div className="flex w-full tile-enter flex-col gap-6">
      {error && <QueryFailed error={error} retry={retry} className="flex-row justify-center p-0" />}
      <Section
        label={t('work.needs')}
        more={moreFailures}
        rows={[
          ...needs.map((work) => <InboxRow key={work.id} work={work} employees={employees} />),
          ...failures.map((row) => <FailureRow key={row.id} notification={row} />),
        ]}
      />
      <Section
        label={t('inbox.finished')}
        rows={finished.map((work) => (
          <InboxRow key={work.id} work={work} employees={employees} />
        ))}
      />
    </div>
  );
};

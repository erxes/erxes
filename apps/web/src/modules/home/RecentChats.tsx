import { orpc } from '@erxes/core-contract/client';
import { IconArrowUpRight, IconLayoutDashboard, IconMessage, IconPin } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, useFormat } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { liveOptions } from '~/lib/live';
import { paths } from '~/lib/paths';
import { assistantOpenState, openThreadAction } from '~/modules/assistant/assistantState';
import { HistoryFailed } from '~/modules/assistant/HistoryDialog';
import { threadTitle } from '~/modules/assistant/useThread';
import { HOME_NS } from './i18n';

const RECENT = 3;

const glass =
  'border border-white/70 bg-white/55 shadow-lg shadow-chart-700/5 backdrop-blur-xl dark:border-white/10 dark:bg-chart-950/45 dark:shadow-black/20';

/** The member's latest conversations, each reopened in the assistant panel. */
const Threads = () => {
  const { t } = useTranslation('assistant');
  const format = useFormat();
  const openThread = useSetAtom(openThreadAction);
  const setOpen = useSetAtom(assistantOpenState);

  const query = useQuery(
    orpc.assistant.threads.queryOptions({
      input: { limit: RECENT },
      select: (page) => page.data,
      ...liveOptions(['assistant'], false),
    }),
  );

  if (query.isError) return <HistoryFailed onRetry={() => void query.refetch()} />;

  if (!query.data?.length) return null;

  return (
    <ul className="grid gap-2 sm:grid-cols-3">
      {query.data.map((thread, index) => {
        const Icon = thread.pinned ? IconPin : IconMessage;

        return (
          <li
            key={thread.id}
            className="animate-appear"
            style={{ '--appear-delay': `${200 + index * 70}ms`, '--appear-y': '6px' }}
          >
            <button
              type="button"
              className={`${glass} group chat-preview grid size-full items-center gap-x-2 gap-y-1 rounded-2xl p-3 text-left transition duration-200 outline-none hover:-translate-y-0.5 hover:bg-white/80 hover:shadow-xl focus-visible:shadow-focus motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:gap-y-3 sm:p-4 dark:hover:bg-chart-900/60`}
              onClick={() => {
                openThread(thread.id);
                setOpen(true);
              }}
            >
              <Icon
                aria-hidden
                className="row-span-2 size-4 text-chart-600 sm:row-span-1 dark:text-chart-300"
              />
              <span className="line-clamp-2 text-sm leading-snug font-medium wrap-anywhere text-chart-950 sm:col-span-3 sm:row-start-2 sm:self-start dark:text-chart-50">
                {threadTitle(thread, t)}
              </span>
              <time
                dateTime={thread.updatedAt}
                className="col-start-2 text-xs text-chart-900/75 sm:row-start-1 dark:text-chart-100/80"
              >
                {format.relative(thread.updatedAt)}
              </time>
              <IconArrowUpRight
                aria-hidden
                className="col-start-3 row-span-2 row-start-1 size-4 text-chart-800/55 transition group-hover:text-chart-600 sm:row-span-1 dark:text-chart-200/70"
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
};

/** Under the composer: the latest chats, the full list, and the way to the dashboard. */
export const RecentChats = ({ dashboard }: { dashboard: () => void }) => {
  const { t } = useTranslation(HOME_NS);

  return (
    <section aria-label={t('recent')} className="flex w-full flex-col gap-3">
      <div className="flex items-center gap-1 px-1">
        <h2 className="mr-auto text-xs font-semibold tracking-widest text-chart-900/75 uppercase dark:text-chart-100/75">
          {t('recent')}
        </h2>
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link to={paths.assistant} />}
        >
          {t('chats')}
        </Button>
        <Button variant="ghost" size="sm" onClick={dashboard}>
          <IconLayoutDashboard />
          {t('dashboard')}
        </Button>
      </div>
      <Threads />
    </section>
  );
};

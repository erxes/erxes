import type { AssistantPageAction } from '@erxes/core-contract';
import {
  IconArrowUpRight,
  IconCheck,
  IconForms,
  IconPointer,
  IconRoute,
} from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { type PageActionStatus, requestPageAction, usePageActionStatus } from './pageActionQueue';
import { isOnPath } from './pageMap';

const ICONS = {
  open: IconArrowUpRight,
  point: IconPointer,
  fill: IconForms,
  tour: IconRoute,
} as const;

const StepDots = ({ count }: { count: number }) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex h-3.5 items-center gap-1">
      <span className="sr-only">
        {t('page-action.steps', {
          count,
          defaultValue_one: '{{count}} step',
          defaultValue_other: '{{count}} steps',
        })}
      </span>
      {Array.from({ length: count }, (_, at) => at).map((at) => (
        <span key={at} aria-hidden className="size-1.5 rounded-full bg-muted-foreground/50" />
      ))}
    </div>
  );
};

const Detail = ({ action }: { action: AssistantPageAction }) => {
  const { t } = useTranslation('assistant');

  if (action.kind === 'tour') return <StepDots count={action.steps?.length ?? 0} />;

  return (
    <p className="truncate text-xs text-muted-foreground">
      {action.kind === 'fill'
        ? t('page-action.fields', {
            count: Object.keys(action.values ?? {}).length,
            path: action.path,
            defaultValue_one: '{{count}} field · {{path}}',
            defaultValue_other: '{{count}} fields · {{path}}',
          })
        : action.path}
    </p>
  );
};

const usePressLabel = ({ kind }: AssistantPageAction, status: PageActionStatus) => {
  const { t } = useTranslation('assistant');

  if (status === 'running') return t('page-action.running', 'Running');

  if (status === 'done' && kind === 'tour') return t('page-action.replay', 'Replay');

  return {
    open: t('page-action.open', 'Open'),
    point: t('page-action.show', 'Show'),
    fill: t('page-action.fill', 'Fill'),
    tour: t('page-action.start', 'Start'),
  }[kind];
};

/** showOnPage's card: its button takes the member to the page and runs the action there. */
export const PageActionCard = ({
  action,
  rowKey,
}: {
  action: AssistantPageAction;
  rowKey: string;
}) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const here = isOnPath(action, pathname);
  const status = usePageActionStatus(rowKey);
  const press = usePressLabel(action, status);
  const Icon = ICONS[action.kind];

  const run = () => {
    if (action.kind !== 'open')
      requestPageAction({ key: `${rowKey}:${Date.now()}`, rowKey, action });

    if (!here) void navigate(action.path);
  };

  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg border bg-background p-2 pl-3">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{action.title}</p>
        <Detail action={action} />
      </div>
      <Button
        type="button"
        size="sm"
        variant={status !== 'idle' || (here && action.kind !== 'open') ? 'secondary' : 'default'}
        disabled={status === 'running' || (here && action.kind === 'open')}
        onClick={run}
      >
        {status === 'done' && <IconCheck aria-hidden />}
        {press}
      </Button>
    </div>
  );
};

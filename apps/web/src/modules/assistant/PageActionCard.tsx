import type { AssistantPageAction } from '@erxes/core-contract';
import { IconArrowUpRight, IconForms, IconPointer } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { requestPageAction } from './pageActionQueue';
import { isOnPath } from './pageMap';

const ICONS = { open: IconArrowUpRight, point: IconPointer, fill: IconForms } as const;

/** showOnPage's card: its button takes the member to the page and runs the action there. */
export const PageActionCard = ({
  action,
  rowKey,
}: {
  action: AssistantPageAction;
  rowKey: string;
}) => {
  const { t } = useTranslation('assistant');
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const here = isOnPath(action, pathname);
  const Icon = ICONS[action.kind];

  const run = () => {
    if (action.kind !== 'open') requestPageAction({ key: `${rowKey}:${Date.now()}`, action });

    if (!here) void navigate(action.path);
  };

  const press = {
    open: t('page-action.open', 'Open'),
    point: t('page-action.show', 'Show'),
    fill: t('page-action.fill', 'Fill'),
  }[action.kind];

  const filled = Object.keys(action.values ?? {}).length;

  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg border bg-background p-2 pl-3">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{action.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {action.kind === 'fill'
            ? t('page-action.fields', {
                count: filled,
                path: action.path,
                defaultValue_one: '{{count}} field · {{path}}',
                defaultValue_other: '{{count}} fields · {{path}}',
              })
            : action.path}
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant={here && action.kind !== 'open' ? 'secondary' : 'default'}
        disabled={here && action.kind === 'open'}
        onClick={run}
      >
        {press}
      </Button>
    </div>
  );
};

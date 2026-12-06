import { IconBox, IconMessageQuestion } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  assistantAgentPath,
  buttonVariants,
  Skeleton,
  type TAssistantAgentCardProps,
  type TRecordSlotProps,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { orpc, PLUGIN } from '~/orpc.ts';
import { HELPER } from './helperKey.ts';

/**
 * The item a conversation with the helper is about, pinned above it in core's chat. Core hides
 * it when it fails, so an item that is gone draws nothing.
 */
export const ItemCard = ({ instance }: TAssistantAgentCardProps) => {
  const item = useQuery(orpc.items.get.queryOptions({ input: { id: instance }, retry: false }));

  if (item.isError) return null;

  return (
    <div className="flex items-start gap-3 rounded-lg border bg-background p-3 text-sm">
      <IconBox aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      {item.data ? (
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-medium">{item.data.name}</span>
          {item.data.description && (
            <span className="line-clamp-2 text-muted-foreground">{item.data.description}</span>
          )}
        </div>
      ) : (
        <Skeleton className="h-4 w-32" />
      )}
    </div>
  );
};

/** The item panel's header action: core's chat with the helper about this item. */
export const AskHelper = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('__id__');

  return (
    <Link
      to={assistantAgentPath({ plugin: PLUGIN, agentKey: HELPER, instance: contentId })}
      className={buttonVariants({ variant: 'ghost', size: 'sm' })}
    >
      <IconMessageQuestion />
      {t('ask-helper', 'Ask helper')}
    </Link>
  );
};

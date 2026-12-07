import { Skeleton } from 'erxes-ui';

import { InboxIntegrationItem } from '@/inbox/channel/components/InboxIntegrationItem';
import { useConversationCountsByIntegration } from '@/inbox/conversations/hooks/useConversationCounts';
import {
  INTEGRATIONS_PER_PAGE_MAX,
  useIntegrations,
} from '@/integrations/hooks/useIntegrations';

/**
 * A channel's active integrations, one sidebar row each, badged with the
 * conversations this user hasn't read and marked when one waits on a reply.
 * Selecting a row narrows the conversation list to that integration.
 * Skipped while the channel is folded, so only expanded channels cost requests.
 */
export const ChannelIntegrationItems = ({
  channelId,
  skip,
  emptyMessage,
}: {
  channelId: string;
  skip?: boolean;
  emptyMessage: string;
}) => {
  const { integrations, loading } = useIntegrations({
    variables: { channelId, limit: INTEGRATIONS_PER_PAGE_MAX },
    skip,
    fetchPolicy: 'cache-and-network',
  });
  const { counts, awaitingCounts } = useConversationCountsByIntegration({
    channelId,
    skip,
  });

  if (skip) return null;

  if (loading && !integrations) {
    return <Skeleton className="w-28 h-4 ml-8 my-1" />;
  }

  const activeIntegrations = (integrations ?? []).filter(
    (integration) => integration.isActive !== false,
  );

  if (!activeIntegrations.length) {
    return (
      <div className="text-sm text-accent-foreground ml-8 my-2">
        {emptyMessage}
      </div>
    );
  }

  return activeIntegrations.map((integration) => (
    <InboxIntegrationItem
      key={integration._id}
      _id={integration._id}
      channelId={channelId}
      kind={integration.kind}
      name={integration.name}
      count={counts[integration._id] || 0}
      awaitingCount={awaitingCounts[integration._id] || 0}
    />
  ));
};

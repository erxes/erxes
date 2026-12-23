import { messageOf, orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { KeyNotice } from '~/modules/assistant/EmptyState';
import { useChatSettings } from '~/modules/chat/useChat';
import { ChannelPage } from '~/modules/chat/ChannelPage';
import type { SavedAgent } from './savedAgent';

/** Open the same pair as Chat. Only resolve its id on entry, never when messages refresh. */
export const EmployeeDirect = ({
  employee,
  renderHeader,
}: {
  employee: SavedAgent & { userId: string };
  renderHeader: (tools?: ReactNode) => ReactNode;
}) => {
  const { t } = useTranslation('chat');
  const settings = useChatSettings();
  const allowed = settings.data?.agentIds;

  const direct = useQuery(
    orpc.chat.openDirect.queryOptions({
      input: { userIds: [employee.userId] },
      staleTime: 'static',
      gcTime: 0,
      retry: false,
    }),
  );

  return (
    <>
      {!direct.isSuccess && renderHeader()}
      <QueryState query={direct}>
        {({ id }) => (
          <ChannelPage
            directId={id}
            renderHeader={(tools) => (
              <>
                {renderHeader(tools)}
                {settings.isError && (
                  <p role="alert" className="px-5 py-3 text-sm text-destructive-text">
                    {messageOf(settings.error)}
                  </p>
                )}
                {allowed && !allowed.includes(employee.userId) && (
                  <output className="border-b bg-muted/50 px-5 py-3 text-sm text-muted-foreground">
                    {t(
                      'employee-replies-off',
                      'Replies from this employee are turned off in Chat settings.',
                    )}
                  </output>
                )}
                {!employee.runsOn && (
                  <div className="px-5 pt-3">
                    <KeyNotice />
                  </div>
                )}
              </>
            )}
          />
        )}
      </QueryState>
    </>
  );
};

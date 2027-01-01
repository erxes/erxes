import { messageOf, orpc } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { KeyNotice } from '~/modules/assistant/EmptyState';
import { SidepanelLayout } from '~/modules/assistant/page/CanvasLayout';
import { SidepanelProvider } from '~/modules/assistant/sidepanel/sidepanelContext';
import { SidepanelToggle } from '~/modules/assistant/sidepanel/SidepanelToggle';
import { ChannelPage } from '~/modules/chat/ChannelPage';
import { useChannel, useChatSettings } from '~/modules/chat/useChat';
import type { SavedAgent } from './savedAgent';

/** The chat with the employee's files, sub-agents and memory beside it. */
const Workspace = ({
  employee,
  channelId,
  renderHeader,
}: {
  employee: SavedAgent & { userId: string };
  channelId: string;
  renderHeader: (tools: ReactNode) => ReactNode;
}) => {
  const threadId = useChannel(channelId).data?.assistantThreadId ?? null;

  return (
    <SidepanelProvider threadId={threadId}>
      <SidepanelLayout
        // The files its answers made open from the chat itself.
        chat={{ threadId, actsAs: employee.userId, agentName: employee.name, artifacts: [] }}
      >
        <ChannelPage
          directId={channelId}
          renderHeader={(tools) =>
            renderHeader(
              <>
                {tools}
                <SidepanelToggle />
              </>,
            )
          }
        />
      </SidepanelLayout>
    </SidepanelProvider>
  );
};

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
          <Workspace
            employee={employee}
            channelId={id}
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

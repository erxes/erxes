import { IconHistory } from '@tabler/icons-react';
import { Button, Sheet } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { lazyNamed } from '~/lib/lazyNamed';
import { paths } from '~/lib/paths';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import type { TeamAgent } from '~/modules/assistant/chatAgent';
import { useNewEmployeeChat } from './useNewEmployeeChat';

const ChatBrowser = lazyNamed(() => import('~/modules/assistant/page/ChatBrowser'), 'ChatBrowser');

/** The team's chats with an AI employee, its workflows' runs among them, from the page's header. */
export const EmployeeChatsSheet = ({ agent }: { agent: TeamAgent }) => {
  const { t } = useTranslation('assistant');
  const [open, setOpen] = useState(false);
  const [threadId] = useQueryState('thread');
  const newChat = useNewEmployeeChat();
  const label = t('employee.chats', 'Chats');

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Button variant="ghost" size="sm" aria-label={label} onClick={() => setOpen(true)}>
        <IconHistory />
        <span className="hidden lg:inline">{label}</span>
      </Button>
      <Sheet.View>
        <Sheet.Header>
          <AgentBloub appearance={agentAppearance(agent)} size="sm" />
          <Sheet.Title>
            {t('employee.chats-with', 'Chats with {{name}}', { name: agent.name })}
          </Sheet.Title>
          <Sheet.Close />
        </Sheet.Header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 bg-background p-3">
          <Suspense fallback={null}>
            <ChatBrowser
              filter={{ actsAs: agent.userId }}
              pathOf={(id) => paths.aiTeam.thread(agent.id, id)}
              currentId={threadId}
              showTime
              onNewChat={() => {
                setOpen(false);
                newChat();
              }}
              onDeleted={(id) => {
                if (id === threadId) newChat();
              }}
              onOpen={() => setOpen(false)}
            />
          </Suspense>
        </div>
      </Sheet.View>
    </Sheet>
  );
};

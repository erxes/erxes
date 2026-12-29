import { IconArrowsMaximize, IconEdit } from '@tabler/icons-react';
import { buttonVariants, IconTip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/lib/paths';
import type { AssistantTab } from '~/modules/assistant/assistantState';
import { ArtifactThreadContext } from '~/modules/assistant/artifacts/canvasContext';
import { Conversation } from '~/modules/assistant/Conversation';
import { IconAction } from '~/modules/assistant/IconAction';

/** The chat Home becomes once the member asks: the box settles at the foot, the reply over it. */
export const HomeChat = ({
  chat,
  onThreadId,
  onNew,
}: {
  chat: AssistantTab;
  onThreadId: (threadId: string) => void;
  onNew: () => void;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <section
      aria-label={t('title', 'Assistant')}
      className="home-chat flex h-full min-w-0 flex-1 flex-col"
    >
      <div className="flex h-12 shrink-0 items-center justify-end gap-1 px-4">
        <IconAction label={t('new-chat', 'New chat')} onClick={onNew}>
          <IconEdit />
        </IconAction>
        {chat.threadId && (
          <IconTip label={t('expand', 'Open as a page')}>
            <Link
              to={paths.assistantThread(chat.threadId)}
              aria-label={t('expand', 'Open as a page')}
              className={buttonVariants({ variant: 'ghost', tone: 'muted', size: 'icon' })}
            >
              <IconArrowsMaximize />
            </Link>
          </IconTip>
        )}
      </div>
      <ArtifactThreadContext value={chat.threadId}>
        <Conversation tab={chat} open onPage onThreadId={onThreadId} onGone={onNew} />
      </ArtifactThreadContext>
    </section>
  );
};

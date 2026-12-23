import type { AssistantTab } from './assistantState';
import { ArtifactThreadContext } from './artifacts/canvasContext';
import { Conversation } from './Conversation';

/** The assistant's chat inside a tile of a page, with its thread for the files it publishes. */
export const TileChat = ({
  tab,
  onThreadId,
  onNewChat,
}: {
  tab: AssistantTab;
  onThreadId: (threadId: string) => void;
  onNewChat: () => void;
}) => (
  <ArtifactThreadContext value={tab.threadId}>
    <Conversation tab={tab} open onPage compact onThreadId={onThreadId} onGone={onNewChat} />
  </ArtifactThreadContext>
);

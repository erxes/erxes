import type { TranscriptMessage } from './transcriptRows';

/** What the member sent here: the chat it went to (null for a new one) and how many messages it had. */
export interface Sent {
  threadId: string | null;
  from: number;
}

interface Watched {
  running: boolean;
  /** Whether the reply was running the last time the panel looked. */
  wasRunning: boolean;
  messages: TranscriptMessage[];
  threadId: string | null;
  sent: Sent | null;
}

/**
 * Whether a reply has just ended: the panel saw it running, or it answers what was sent here and
 * was done before the panel first saw it. A new chat learns its thread from the reply to its first
 * message, so a short reply can end before the panel watches it.
 */
export const replyEnded = ({ running, wasRunning, messages, threadId, sent }: Watched) => {
  if (running) return false;

  if (wasRunning) return true;

  return (
    sent !== null &&
    (sent.threadId ?? threadId) === threadId &&
    messages.slice(sent.from).some((message) => message.role === 'assistant')
  );
};

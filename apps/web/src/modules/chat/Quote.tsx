import type { ChatMessage, ChatQuote } from '@erxes/core-contract';
import { IconX } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { atom, useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { hasUi, withoutUi } from '~/modules/assistant/ui/blocks';
import { clock } from './clock';
import { useJumpToMessage } from './messageJump';

/** The message the member is answering, in the conversation it is in. */
const replyingState = atom<ChatMessage | null>(null);

/** The message being answered here; none while writing in a thread. */
export const useReplying = (channelId: string, threadId: string | undefined) => {
  const [message, setMessage] = useAtom(replyingState);

  return {
    replying: !threadId && message?.channelId === channelId ? message : null,
    reply: setMessage,
    stop: () => setMessage(null),
  };
};

/** What a message says in one line: its words, or what it carries without any. */
export const useBrief = () => {
  const { t } = useTranslation('chat');

  return ({
    body,
    voiceSeconds,
    deleted = false,
  }: Pick<ChatQuote, 'body' | 'voiceSeconds'> & { deleted?: boolean }) => {
    if (deleted) return t('deleted', 'This message was deleted.');

    if (voiceSeconds !== null)
      return t('voice-message', 'Voice message, {{length}}', { length: clock(voiceSeconds) });

    if (hasUi(body)) return withoutUi(body) || t('interactive-view', 'Interactive view');

    return body;
  };
};

const QuoteText = ({ name, text }: { name: string; text: string }) => (
  <span className="flex min-w-0 flex-1 flex-col border-l-2 border-primary pl-2 text-left">
    <span className="truncate text-xs font-semibold text-primary-text">{name}</span>
    <span className="truncate text-xs text-muted-foreground">{text}</span>
  </span>
);

/** The message this one answers; pressing it goes to it, however far back it is. */
export const Quote = ({ quote, channelId }: { quote: ChatQuote; channelId: string }) => {
  const { t } = useTranslation('chat');
  const brief = useBrief();
  const jump = useJumpToMessage();

  return (
    <button
      type="button"
      onClick={() => jump({ channelId, id: quote.id })}
      className="flex w-fit max-w-full rounded-md bg-muted/60 py-1 pr-3 pl-1.5 hover:bg-muted"
    >
      <QuoteText name={quote.name ?? t('someone', 'Someone')} text={brief(quote)} />
    </button>
  );
};

/** Over the composer: the message being answered, and the way to stop. */
export const ReplyingBar = ({ message, onStop }: { message: ChatMessage; onStop: () => void }) => {
  const { t } = useTranslation('chat');
  const brief = useBrief();

  const name =
    message.person?.name ??
    message.person?.email ??
    message.author?.name ??
    t('someone', 'Someone');

  return (
    <div className="flex items-center gap-2 border-b px-3 py-2">
      <QuoteText
        name={t('replying-to', 'Reply to {{name}}', { name })}
        text={brief({ body: message.body, voiceSeconds: message.voice?.seconds ?? null })}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('stop-replying', 'Stop replying')}
        onClick={onStop}
      >
        <IconX />
      </Button>
    </div>
  );
};

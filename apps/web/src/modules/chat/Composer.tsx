import type { User } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconArrowUp, IconAt } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, IconTip, isAiMember, memberName } from 'erxes-ui';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { AttachButton, AttachedFiles, useAttachments } from '~/modules/activity/NoteAttachments';
import { MentionSuggestions } from '~/modules/activity/NoteComposer';
import { useMentions } from '~/modules/activity/useMentions';
import { EmojiPicker } from './EmojiPicker';
import { TypingLine } from './TypingLine';
import { useSendMessage } from './useChat';

/** Typing goes out at most this often while someone writes. */
const TYPING_EVERY_MS = 3000;

const personOption = (member: User) => (
  <>
    <UserAvatar
      name={memberName(member)}
      src={member.avatarUrl}
      ai={isAiMember(member)}
      className="size-5"
    />
    <span className="min-w-0 flex-1 truncate">{memberName(member)}</span>
    {isAiMember(member) && <span className="text-2xs text-muted-foreground">AI</span>}
  </>
);

/** Tells the conversation the member is typing, at most every few seconds. */
const useTypingSignal = (channelId: string) => {
  const typing = useMutation(orpc.chat.typing.mutationOptions({ onError: () => undefined }));
  const last = useRef(0);

  return () => {
    const now = Date.now();

    if (now - last.current < TYPING_EVERY_MS) return;

    last.current = now;
    typing.mutate({ id: channelId });
  };
};

/** The draft: its text, mentions and files, sending it, and inserting at the caret. */
const useDraft = (channelId: string, threadId: string | undefined) => {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState('');
  const mentions = useMentions({ body, setBody, initial: [], textarea });
  const attachments = useAttachments();
  const send = useSendMessage();
  const ready = (body.trim().length > 0 || attachments.files.length > 0) && !attachments.uploading;

  const submit = () => {
    if (!ready || send.isPending) return;

    const text = body.trim() || attachments.files.map((file) => file.name).join(', ');

    send.mutate(
      {
        channelId,
        threadId,
        body: text,
        mentions: mentions.mentionsIn(text),
        fileIds: attachments.files.map((file) => file.id),
      },
      {
        onSuccess: () => {
          setBody('');
          mentions.reset();
          attachments.reset();
        },
      },
    );
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentions.onKeyDown(event)) return;

    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const insert = (text: string) => {
    const at = textarea.current?.selectionStart ?? body.length;

    setBody(`${body.slice(0, at)}${text}${body.slice(at)}`);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(at + text.length, at + text.length);
    });
  };

  return {
    textarea,
    body,
    setBody,
    mentions,
    attachments,
    ready,
    pending: send.isPending,
    submit,
    onKeyDown,
    insert,
  };
};

type Draft = ReturnType<typeof useDraft>;

const Toolbar = ({ draft }: { draft: Draft }) => {
  const { t } = useTranslation('chat');

  return (
    <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
      <AttachButton onAttach={draft.attachments.attach} />
      <EmojiPicker onPick={draft.insert} />
      <IconTip label={t('mention', 'Mention someone')}>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('mention', 'Mention someone')}
          onClick={() => draft.insert(draft.body.endsWith(' ') || !draft.body ? '@' : ' @')}
        >
          <IconAt />
        </Button>
      </IconTip>
      <span className="ml-auto hidden pr-2 text-2xs text-muted-foreground @2xl:inline">
        {t('composer-hint', 'Enter to send · Shift + Enter for a new line · Markdown works')}
      </span>
      <IconTip label={t('send', 'Send')}>
        <Button
          type="button"
          size="icon"
          aria-label={t('send', 'Send')}
          disabled={!draft.ready || draft.pending}
          onClick={draft.submit}
        >
          <IconArrowUp />
        </Button>
      </IconTip>
    </div>
  );
};

/**
 * Writes a message: Markdown, @mentions of teammates and AI employees, emoji and files. Enter
 * sends, Shift+Enter breaks the line.
 */
export const Composer = ({
  channelId,
  threadId,
  placeholder,
  focusOnOpen = false,
}: {
  channelId: string;
  threadId?: string;
  placeholder: string;
  focusOnOpen?: boolean;
}) => {
  const { t } = useTranslation('chat');
  const draft = useDraft(channelId, threadId);
  const { textarea, mentions, attachments } = draft;
  const signalTyping = useTypingSignal(channelId);

  // The conversation (or thread) just opened is where the member came to write; it remounts
  // for each one (keyed by its id).
  useEffect(() => {
    if (focusOnOpen) textarea.current?.focus();
  }, [focusOnOpen, textarea]);

  return (
    <div className="@container flex flex-col gap-1 px-5 pb-4">
      <TypingLine channelId={channelId} />
      <div className="relative rounded-xl border bg-background shadow-xs transition-colors focus-within:border-primary/50 focus-within:shadow-sm">
        <textarea
          ref={textarea}
          value={draft.body}
          rows={1}
          aria-label={placeholder}
          placeholder={placeholder}
          className="block field-sizing-content max-h-60 min-h-11 w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground"
          onChange={(event) => {
            draft.setBody(event.target.value);
            mentions.onType(event.target.value, event.target.selectionStart);
            signalTyping();
          }}
          onKeyDown={draft.onKeyDown}
          onBlur={() => setTimeout(mentions.close, 150)}
        />
        {mentions.suggestions.length > 0 && (
          <MentionSuggestions
            items={mentions.suggestions}
            keyOf={(member) => member.id}
            highlight={mentions.highlight}
            placement="above"
            label={t('mention', 'Mention someone')}
            onPick={mentions.pick}
          >
            {personOption}
          </MentionSuggestions>
        )}
        {(attachments.files.length > 0 || attachments.uploading > 0) && (
          <AttachedFiles
            files={attachments.files}
            uploading={attachments.uploading}
            onRemove={attachments.remove}
          />
        )}
        <Toolbar draft={draft} />
      </div>
    </div>
  );
};

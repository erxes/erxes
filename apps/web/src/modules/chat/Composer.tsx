import type { ChatChannel } from '@erxes/core-contract';
import { orpc } from '@erxes/core-contract/client';
import { IconArrowUp, IconAt } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, IconTip, memberName } from 'erxes-ui';
import { type KeyboardEvent, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AttachButton, AttachedFiles, useAttachments } from '~/modules/activity/NoteAttachments';
import { MentionSuggestions } from '~/modules/activity/NoteComposer';
import { useMentions } from '~/modules/activity/useMentions';
import { AddAgentChips, MentionOption, useChannelMentions } from './ChannelMentions';
import { onMentionAsked } from './chatState';
import { EmojiPicker } from './EmojiPicker';
import { useMemberMap } from './Reactions';
import { TypingLine } from './TypingLine';
import { useChatAction, useSendMessage } from './useChat';

/** Typing goes out at most this often while someone writes. */
const TYPING_EVERY_MS = 3000;

/** Tells the conversation the member is typing, at most every few seconds. */
const useTypingSignal = (channelId: string, threadId: string | undefined) => {
  const typing = useMutation(orpc.chat.typing.mutationOptions({ onError: () => undefined }));
  const last = useRef(0);

  return () => {
    const now = Date.now();

    if (now - last.current < TYPING_EVERY_MS) return;

    last.current = now;
    typing.mutate({ id: channelId, threadId });
  };
};

const useText = () => {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState('');

  const place = (next: string, caret: number) => {
    setBody(next);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(caret, caret);
    });
  };

  const insert = (text: string) => {
    const at = textarea.current?.selectionStart ?? body.length;

    place(`${body.slice(0, at)}${text}${body.slice(at)}`, at + text.length);
  };

  const append = (text: string) => {
    const next = `${body}${body && !body.endsWith(' ') ? ' ' : ''}${text}`;

    place(next, next.length);
  };

  return { textarea, body, setBody, insert, append };
};

/** The draft: its text, mentions and files, sending it, and inserting at the caret. */
const useDraft = (channel: ChatChannel, threadId: string | undefined) => {
  const typed = useText();
  const { textarea, body, setBody } = typed;
  const roster = useChannelMentions(channel);

  const mentions = useMentions({
    body,
    setBody,
    initial: [],
    textarea,
    suggest: roster.suggest,
    onPick: roster.onPick,
  });

  const attachments = useAttachments();
  const send = useSendMessage();
  const { failed } = useChatAction();
  const addMembers = useMutation(orpc.chat.addMembers.mutationOptions({ onError: failed }));
  const pending = send.isPending || addMembers.isPending;
  const ready = (body.trim().length > 0 || attachments.files.length > 0) && !attachments.uploading;

  const deliver = (text: string, mentioned: string[]) =>
    send.mutate(
      {
        channelId: channel.id,
        threadId,
        body: text,
        mentions: mentioned,
        fileIds: attachments.files.map((file) => file.id),
      },
      {
        onSuccess: () => {
          setBody('');
          mentions.reset();
          roster.reset();
          attachments.reset();
        },
      },
    );

  const submit = () => {
    if (!ready || pending) return;

    const text = body.trim() || attachments.files.map((file) => file.name).join(', ');
    const mentioned = mentions.mentionsIn(text);
    const joining = roster.toAdd(mentioned);

    if (!joining.length) {
      deliver(text, mentioned);

      return;
    }

    addMembers.mutate(
      { id: channel.id, userIds: joining },
      { onSuccess: () => deliver(text, mentioned) },
    );
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentions.onKeyDown(event)) return;

    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return { ...typed, mentions, roster, attachments, ready, pending, submit, onKeyDown };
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
  channel,
  threadId,
  placeholder,
  focusOnOpen = false,
}: {
  channel: ChatChannel;
  threadId?: string;
  placeholder: string;
  focusOnOpen?: boolean;
}) => {
  const { t } = useTranslation('chat');
  const draft = useDraft(channel, threadId);
  const { textarea, mentions, roster, attachments } = draft;
  const signalTyping = useTypingSignal(channel.id, threadId);
  const team = useMemberMap();

  // The conversation (or thread) just opened is where the member came to write; it remounts
  // for each one (keyed by its id).
  useEffect(() => {
    if (focusOnOpen) textarea.current?.focus();
  }, [focusOnOpen, textarea]);

  const mentionAsked = useEffectEvent(
    ({ channelId, userId }: { channelId: string; userId: string }) => {
      const member = team.get(userId);

      if (threadId || channelId !== channel.id || !member) return;

      draft.append(`@${memberName(member)} `);
      mentions.remember(member.id);
    },
  );

  useEffect(() => onMentionAsked(mentionAsked), []);

  return (
    <div className="@container flex flex-col gap-1 px-5 pb-4">
      <TypingLine channelId={channel.id} threadId={threadId} />
      <div className="relative rounded-xl border bg-background shadow-xs transition-colors focus-within:border-primary/50 focus-within:shadow-sm">
        <AddAgentChips
          channel={channel}
          mentions={roster}
          mentioned={mentions.mentionsIn(draft.body)}
        />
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
            groupOf={roster.groupOf}
            onPick={mentions.pick}
          >
            {(member) => <MentionOption member={member} place={roster.placeOf(member)} />}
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

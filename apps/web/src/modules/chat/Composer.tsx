import {
  CHAT_SECTIONS_MAX,
  CHAT_SECTION_TEXT_MAX,
  type ChatPerson,
  type ChatSection,
  type FileInfo,
} from '@erxes/core-contract';
import { IconArrowUp, IconAt } from '@tabler/icons-react';
import { Button, IconTip } from 'erxes-ui';
import { atom, useAtom } from 'jotai';
import { type KeyboardEvent, Suspense, use, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '~/components/UserAvatar';
import { lazyNamed } from '~/lib/lazyNamed';
import { AttachButton, AttachedFiles, useAttachments } from '~/modules/activity/NoteAttachments';
import { MentionSuggestions } from '~/modules/activity/MentionSuggestions';
import { useMentions } from '~/modules/activity/useMentions';
import { PickButton } from '~/modules/assistant/PickButton';
import { usePickingFor } from '~/modules/assistant/pickerSession';
import { type Picked, usePagePicker } from '~/modules/assistant/usePagePicker';
import { useDroppedFiles } from './ChatDropZone';
import { ChatNavContext } from './chatState';
import { EmojiPicker } from './EmojiPicker';
import { ReplyingBar, useReplying } from './Quote';
import { useTypingSignal } from './typing';
import { useMentionPeople, useSendMessage } from './useChat';
import { RecordButton, RecordingBar, useVoiceRecorder } from './VoiceRecorder';

const PickedParts = lazyNamed(() => import('./PickedParts'), 'PickedParts');

const personName = (person: ChatPerson) => person.name ?? person.email ?? '';

const personOption = (person: ChatPerson) => (
  <>
    <UserAvatar
      name={personName(person)}
      src={person.avatarUrl}
      ai={person.kind === 'agent'}
      className="size-5"
    />
    <span className="min-w-0 flex-1 truncate">{personName(person)}</span>
    {person.kind === 'agent' && <span className="text-2xs text-muted-foreground">AI</span>}
  </>
);

/** A picked part of the page as a message carries it. */
const sectionOf = ({ key, title, selection, place }: Picked): ChatSection[] =>
  selection
    ? [
        {
          id: key,
          title,
          path: place.path,
          text: selection.text.slice(0, CHAT_SECTION_TEXT_MAX),
          snapshot: selection.snapshot,
          width: selection.width,
          height: selection.height,
          locator: place.locator,
        },
      ]
    : [];

/** A draft on a conversation's own page, kept while the member is away selecting parts for it. */
const awayDraftState = atom<{
  owner: string;
  body: string;
  mentions: string[];
  files: FileInfo[];
  parts: Picked[];
} | null>(null);

/** The draft's text, mentions, files and picked parts; selecting more keeps them all. */
const useDraftParts = (channelId: string, threadId: string | undefined) => {
  // The same conversation can be open on its page and in the chat panel.
  const place = use(ChatNavContext) ? 'page' : 'panel';
  const owner = [place, channelId, threadId].join(':');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [away, setAway] = useAtom(awayDraftState);
  const pickingFor = usePickingFor();
  const [kept] = useState(() => (away?.owner === owner && pickingFor(owner) ? away : null));
  const [body, setBody] = useState(kept?.body ?? '');
  const people = useMentionPeople(channelId);

  const mentions = useMentions({
    people,
    nameOf: personName,
    body,
    setBody,
    initial: kept?.mentions ?? [],
    textarea,
  });

  const attachments = useAttachments(kept?.files);

  const picker = usePagePicker({
    owner,
    textarea,
    limit: CHAT_SECTIONS_MAX,
    initial: kept?.parts,
  });

  const startPicking = () => {
    setAway({
      owner,
      body,
      mentions: mentions.mentions,
      files: attachments.files,
      parts: picker.items,
    });
    picker.start();
  };

  return {
    textarea,
    body,
    setBody,
    mentions,
    attachments,
    picker: { ...picker, start: startPicking },
  };
};

/** The draft, sending it, and inserting at the caret. */
const useDraft = (channelId: string, threadId: string | undefined) => {
  const parts = useDraftParts(channelId, threadId);
  const { textarea, body, setBody, mentions, attachments, picker } = parts;
  const send = useSendMessage();
  const typing = useTypingSignal(channelId, threadId);
  const { replying, stop } = useReplying(channelId, threadId);
  const recorder = useVoiceRecorder({ channelId, threadId, replyToId: replying?.id }, stop);
  const sections = picker.items.flatMap(sectionOf);

  const ready =
    (body.trim().length > 0 || attachments.files.length > 0 || sections.length > 0) &&
    !attachments.uploading &&
    !picker.capturing;

  const submit = () => {
    if (!ready || send.isPending) return;

    // Without words, a message says what it carries.
    const text =
      body.trim() ||
      [
        ...attachments.files.map((file) => file.name),
        ...sections.map((section) => section.title),
      ].join(', ');

    send.mutate(
      {
        channelId,
        threadId,
        body: text,
        mentions: mentions.mentionsIn(text),
        fileIds: attachments.files.map((file) => file.id),
        sections,
        replyToId: replying?.id,
      },
      {
        onSuccess: () => {
          typing.stop();
          stop();
          setBody('');
          mentions.reset();
          attachments.reset();
          picker.clear();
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

  const write = (text: string) => {
    setBody(text);

    if (text.trim()) typing.signal();
  };

  const insert = (text: string) => {
    const at = textarea.current?.selectionStart ?? body.length;

    write(`${body.slice(0, at)}${text}${body.slice(at)}`);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(at + text.length, at + text.length);
    });
  };

  return {
    ...parts,
    ready,
    replying,
    stopReplying: stop,
    recorder,
    pending: send.isPending,
    submit,
    onKeyDown,
    write,
    insert,
  };
};

type Draft = ReturnType<typeof useDraft>;

const Toolbar = ({ draft }: { draft: Draft }) => {
  const { t } = useTranslation('chat');

  return (
    <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
      <AttachButton onAttach={draft.attachments.attach} />
      <PickButton
        picker={draft.picker}
        // An upload can't follow the draft to another page and back.
        disabled={draft.attachments.uploading > 0 || draft.picker.capturing}
      />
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
      <RecordButton recorder={draft.recorder} />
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
 * Writes a message: Markdown, @mentions of the conversation's people and AI employees, emoji and
 * files. Enter sends, Shift+Enter breaks the line.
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
  const { textarea, mentions, attachments, picker } = draft;

  const replyingId = draft.replying?.id;

  // Recording hides the draft, so nothing is dropped into it then.
  useDroppedFiles((files) => {
    void attachments.attach(files);
    textarea.current?.focus();
  }, !draft.recorder.active);

  // The conversation (or thread) just opened is where the member came to write; it remounts
  // for each one (keyed by its id). Answering a message goes on in the composer too.
  useEffect(() => {
    if (focusOnOpen || replyingId) textarea.current?.focus();
  }, [focusOnOpen, replyingId, textarea]);

  if (draft.recorder.active)
    return (
      <div className="px-5 pt-1 pb-4">
        <div className="rounded-xl border border-primary/50 bg-background shadow-sm">
          <RecordingBar recorder={draft.recorder} />
        </div>
      </div>
    );

  return (
    <div className="@container px-5 pt-1 pb-4">
      <div className="relative rounded-xl border bg-background shadow-xs transition-colors focus-within:border-primary/50 focus-within:shadow-sm">
        {draft.replying && <ReplyingBar message={draft.replying} onStop={draft.stopReplying} />}
        <textarea
          ref={textarea}
          value={draft.body}
          rows={1}
          aria-label={placeholder}
          placeholder={placeholder}
          className="block field-sizing-content max-h-60 min-h-11 w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground"
          onChange={(event) => {
            draft.write(event.target.value);
            mentions.onType(event.target.value, event.target.selectionStart);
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
        {picker.items.length > 0 && (
          <Suspense fallback={null}>
            <PickedParts picker={picker} />
          </Suspense>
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

import {
  ASSISTANT_TEXT_MAX,
  type AssistantAttachment,
  type AssistantMention,
  type AssistantPage,
  type AssistantSelection,
} from '@erxes/core-contract';
import { cn, Textarea } from 'erxes-ui';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ComposerPlace, takeComposerFocus } from './assistantState';
import { AttachButton, AttachmentTray } from './ComposerAttachments';
import { MENTION_MENU_ID, MentionMenu } from './MentionMenu';
import { withRecordLinks } from './mentionSegments';
import { ModelPicker } from './ModelPicker';
import { PageContextChip } from './PageContextChip';
import { PickButton } from './PickButton';
import { useManagedAi } from './providers';
import { SendButtons } from './SendButtons';
import type { Attachments } from './useAttachments';
import { useComposerMentions } from './useComposerMentions';
import type { ModelRunState } from './useModelRun';
import { useFileDrop } from './useFileDrop';
import { usePagePicker } from './usePagePicker';
import type { WhenBusy } from './waitingMessages';

export type ComposerBlock = 'no-key' | null;

const usePlaceholder = (
  block: ComposerBlock,
  agentName: string | null,
  custom: string | undefined,
) => {
  const { t } = useTranslation('assistant');
  const erxesAiOnly = useManagedAi();

  switch (block) {
    case 'no-key':
      return erxesAiOnly
        ? t('erxes-ai-unavailable', 'erxes AI is not available right now')
        : t('composer.no-provider', 'Connect an AI provider to start');
    case null:
      if (custom !== undefined) return custom;

      return agentName === null
        ? t('composer.placeholder', 'Ask anything, @ to mention a record')
        : t('composer.agent-placeholder', 'Message {{name}}', { name: agentName });
  }
};

export interface ComposerMessage {
  text: string;
  mentions: AssistantMention[];
  page: AssistantPage | null;
  files: AssistantAttachment[];
  selections: AssistantSelection[];
}

const useDraft = (
  canSend: boolean,
  page: AssistantPage | null,
  attachments: Attachments,
  bodyMax: number,
  onSend: (message: ComposerMessage, when: WhenBusy) => void,
) => {
  const [text, setText] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mentions = useComposerMentions({ body: text, setBody: setText, textarea });
  // The side panel keeps this box, and its draft, while the member selects.
  const picker = usePagePicker({ owner: useId(), textarea });
  const { files } = attachments;
  const { selections } = picker;
  const settled = !attachments.uploading && !picker.capturing;
  const hasContent = text.trim().length > 0 || files.length > 0 || selections.length > 0;
  const message = text.trim();
  const over = withRecordLinks(message, mentions.inText(message)).length - bodyMax;
  const ready = canSend && settled && hasContent && over <= 0;

  const send = (when: WhenBusy) => {
    if (!ready) return;

    onSend({ text: message, mentions: mentions.inText(message), page, files, selections }, when);
    setText('');
    mentions.reset();
    attachments.clear();
    picker.clear();
  };

  /** Puts words back before the ones typed since: a stop takes back what waited. */
  const restore = (words: string) => {
    if (words) setText((typed) => [words, typed].filter(Boolean).join('\n\n'));
  };

  return { text, setText, textarea, mentions, attachments, picker, over, ready, send, restore };
};

const composerKey = (
  event: React.KeyboardEvent<HTMLTextAreaElement>,
  stop: (() => void) | null,
  send: (when: WhenBusy) => void,
) => {
  if (event.key === 'Escape' && stop) {
    event.preventDefault();
    stop();
  } else if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
    event.preventDefault();
    send(event.altKey ? 'followUp' : 'steer');
  }
};

const TooLong = ({ over }: { over: number }) => {
  const { t } = useTranslation('assistant');

  return (
    <output className="px-2 text-xs text-destructive-text">
      {t('composer.too-long', 'Too long by {{over}} characters', { over })}
    </output>
  );
};

interface ComposerProps {
  open: boolean;
  place?: ComposerPlace;
  roomy: boolean;
  /** The member's model choice; null where the one they talk to has its own model. */
  model: ModelRunState | null;
  agentName: string | null;
  busy: boolean;
  block: ComposerBlock;
  blockShown: boolean;
  page: AssistantPage | null;
  attachments: Attachments;
  onHidePage: () => void;
  /** `when` counts while it works: whether the message joins the work or waits for its end. */
  onSend: (message: ComposerMessage, when: WhenBusy) => void;
  /** Gives back the words that waited, for the box to hold again. */
  onStop: () => string;
  /** A message may be sent while it works. */
  addsWhileBusy?: boolean;
  placeholder?: string;
  /** The longest message whoever gets it takes, its records written as links. */
  bodyMax?: number;
  minimal?: boolean;
  /** A page shows beside the chat, so the member can select part of it. */
  canPick?: boolean;
  /** Beside the paperclip: whom the message is for. */
  to?: ReactNode;
}

/** The message box; talking to a plugin's agent (`agentName`), the agent's plugin picks the model. */
export const Composer = ({
  open,
  place = 'chat',
  roomy,
  model,
  agentName,
  busy,
  block,
  blockShown,
  page,
  attachments,
  onHidePage,
  onSend,
  onStop,
  addsWhileBusy = false,
  placeholder: customPlaceholder,
  bodyMax = Infinity,
  minimal = false,
  canPick = false,
  to,
}: ComposerProps) => {
  const { t } = useTranslation('assistant');
  const picks = !minimal && canPick;
  const placeholder = usePlaceholder(blockShown ? null : block, agentName, customPlaceholder);
  const locked = block !== null;
  const draft = useDraft((addsWhileBusy || !busy) && !locked, page, attachments, bodyMax, onSend);
  const { mentions, textarea } = draft;
  const stop = () => draft.restore(onStop());
  const { onPaste } = useFileDrop(attachments.add, !locked && !minimal);
  const listed = mentions.open && mentions.options.length > 0;

  useEffect(() => {
    if (open && takeComposerFocus(place)) textarea.current?.focus();
  }, [open, place, textarea]);

  return (
    <form
      className="ask-box @container relative mx-auto flex w-full max-w-3xl flex-col gap-1 rounded-3xl p-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        draft.send('steer');
      }}
    >
      {!minimal && <MentionMenu mentions={mentions} />}
      {page && <PageContextChip page={page} onRemove={onHidePage} />}
      <AttachmentTray attachments={draft.attachments} picker={draft.picker} />
      <Textarea
        ref={textarea}
        variant="ghost"
        text="prose"
        aria-label={t('composer.label', 'Message')}
        aria-autocomplete="list"
        aria-controls={listed ? MENTION_MENU_ID : undefined}
        aria-activedescendant={listed ? `${MENTION_MENU_ID}-${mentions.highlight}` : undefined}
        placeholder={placeholder}
        disabled={locked}
        value={draft.text}
        maxLength={ASSISTANT_TEXT_MAX}
        className={cn('max-h-48', roomy ? 'min-h-18' : 'min-h-10')}
        onPaste={onPaste}
        onChange={(event) => {
          draft.setText(event.target.value);

          if (!minimal) mentions.onType(event.target.value, event.target.selectionStart);
        }}
        onBlur={() => setTimeout(mentions.close, 150)}
        onKeyDown={(event) => {
          if (minimal || !mentions.onKeyDown(event))
            composerKey(event, busy ? stop : null, draft.send);
        }}
      />
      {draft.over > 0 && <TooLong over={draft.over} />}
      <div className="flex min-w-0 items-end gap-0.5">
        {!minimal && <AttachButton attachments={draft.attachments} disabled={locked} />}
        {picks && <PickButton picker={draft.picker} disabled={locked} />}
        {to}
        <span className="flex-1" />
        {model && agentName === null && !locked && <ModelPicker state={model} disabled={busy} />}
        <SendButtons busy={busy} ready={draft.ready} onSend={draft.send} onStop={stop} />
      </div>
    </form>
  );
};

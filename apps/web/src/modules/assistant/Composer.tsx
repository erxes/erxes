import {
  ASSISTANT_TEXT_MAX,
  type AssistantAttachment,
  type AssistantMention,
  type AssistantPage,
  type AssistantSelection,
} from '@erxes/core-contract';
import { IconArrowUp, IconPlayerStopFilled } from '@tabler/icons-react';
import { Button, cn, IconTip, Textarea } from 'erxes-ui';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ComposerPlace, takeComposerFocus } from './assistantState';
import { AttachButton, AttachmentTray, PickButton } from './ComposerAttachments';
import { MENTION_MENU_ID, MentionMenu } from './MentionMenu';
import { ModelPicker } from './ModelPicker';
import { PageContextChip } from './PageContextChip';
import { useManagedAi } from './providers';
import type { Attachments } from './useAttachments';
import { useComposerMentions } from './useComposerMentions';
import type { ModelRunState } from './useModelRun';
import { useFileDrop } from './useFileDrop';
import { usePagePicker } from './usePagePicker';

export type ComposerBlock = 'no-key' | null;

const usePlaceholder = (block: ComposerBlock, agentName: string | null) => {
  const { t } = useTranslation('assistant');
  const erxesAiOnly = useManagedAi();

  switch (block) {
    case 'no-key':
      return erxesAiOnly
        ? t('erxes-ai-unavailable', 'erxes AI is not available right now')
        : t('composer.no-provider', 'Connect an AI provider to start');
    case null:
      return agentName === null
        ? t('composer.placeholder', 'Ask anything, @ to mention a record')
        : t('composer.agent-placeholder', 'Message {{name}}', { name: agentName });
  }
};

const SendButton = ({
  busy,
  canSend,
  onStop,
}: {
  busy: boolean;
  canSend: boolean;
  onStop: () => void;
}) => {
  const { t } = useTranslation('assistant');

  return busy ? (
    <IconTip label={t('composer.stop', 'Stop')} hotkey="Esc">
      <Button
        type="button"
        size="round"
        className="shrink-0"
        variant="secondary"
        aria-label={t('composer.stop', 'Stop')}
        onClick={onStop}
      >
        <IconPlayerStopFilled className="icon-pop size-3.5" />
      </Button>
    </IconTip>
  ) : (
    <IconTip label={t('composer.send', 'Send')} hotkey="Enter">
      <Button
        type="submit"
        size="round"
        className="shrink-0"
        aria-label={t('composer.send', 'Send')}
        disabled={!canSend}
      >
        <IconArrowUp className="size-4.5" stroke={2.2} />
      </Button>
    </IconTip>
  );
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
  onSend: (message: ComposerMessage) => void,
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
  const ready = canSend && settled && hasContent;

  const send = () => {
    if (!ready) return;

    const message = text.trim();

    onSend({ text: message, mentions: mentions.inText(message), page, files, selections });
    setText('');
    mentions.reset();
    attachments.clear();
    picker.clear();
  };

  return { text, setText, textarea, mentions, attachments, picker, ready, send };
};

const composerKey = (
  event: React.KeyboardEvent<HTMLTextAreaElement>,
  stop: (() => void) | null,
  send: () => void,
) => {
  if (event.key === 'Escape' && stop) {
    event.preventDefault();
    stop();
  } else if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
    event.preventDefault();
    send();
  }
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
  onSend: (message: ComposerMessage) => void;
  onStop: () => void;
  placeholder?: string;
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
  placeholder: customPlaceholder,
  minimal = false,
  canPick = false,
  to,
}: ComposerProps) => {
  const { t } = useTranslation('assistant');
  const picks = !minimal && canPick;
  const shownBlock = blockShown ? null : block;
  const defaultPlaceholder = usePlaceholder(shownBlock, agentName);

  const placeholder =
    shownBlock === null && customPlaceholder !== undefined ? customPlaceholder : defaultPlaceholder;

  const locked = block !== null;
  const draft = useDraft(!busy && !locked, page, attachments, onSend);
  const { mentions, textarea } = draft;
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
        draft.send();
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
            composerKey(event, busy ? onStop : null, draft.send);
        }}
      />
      <div className="flex min-w-0 items-end gap-0.5">
        {!minimal && <AttachButton attachments={draft.attachments} disabled={locked} />}
        {picks && <PickButton picker={draft.picker} disabled={locked} />}
        {to}
        <span className="flex-1" />
        {model && agentName === null && !locked && <ModelPicker state={model} disabled={busy} />}
        <SendButton busy={busy} canSend={draft.ready} onStop={onStop} />
      </div>
    </form>
  );
};

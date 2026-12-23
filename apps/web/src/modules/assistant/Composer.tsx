import {
  ASSISTANT_TEXT_MAX,
  type AssistantAttachment,
  type AssistantMention,
  type AssistantPage,
  type AssistantSelection,
} from '@erxes/core-contract';
import { IconPlayerStopFilled, IconSend2 } from '@tabler/icons-react';
import { Button, cn, IconTip, Textarea } from 'erxes-ui';
import { type ClipboardEvent, type DragEvent, useEffect, useId, useRef, useState } from 'react';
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
import { usePagePicker } from './usePagePicker';

export type ComposerBlock = 'no-key' | null;

const usePlaceholder = (block: ComposerBlock, agentName: string | null) => {
  const { t } = useTranslation('assistant');
  const erxesAiOnly = useManagedAi();

  switch (block) {
    case 'no-key':
      return erxesAiOnly
        ? t('erxes-ai-unavailable', 'Erxes AI is not available right now')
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
        variant={canSend ? 'default' : 'secondary'}
        aria-label={t('composer.send', 'Send')}
        disabled={!canSend}
      >
        <IconSend2 className="icon-pop size-4" />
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

const filesOf = (transfer: DataTransfer) => [...transfer.files];

const isJson = (text: string) => {
  try {
    JSON.parse(text);

    return true;
  } catch {
    return false;
  }
};

const pastedFile = (pasted: string, name: string) =>
  isJson(pasted)
    ? new File([pasted], `${name}.json`, { type: 'application/json' })
    : new File([pasted], `${name}.txt`, { type: 'text/plain' });

const pastedFiles = (event: ClipboardEvent<HTMLTextAreaElement>, name: string) => {
  if (event.clipboardData.files.length) return filesOf(event.clipboardData);

  const pasted = event.clipboardData.getData('text/plain');
  const { value, selectionStart, selectionEnd } = event.currentTarget;
  const length = value.length - (selectionEnd - selectionStart) + pasted.length;

  return length > ASSISTANT_TEXT_MAX ? [pastedFile(pasted, name)] : [];
};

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

const hasFiles = (event: globalThis.DragEvent) =>
  event.dataTransfer?.types.includes('Files') ?? false;

/** Files are being dragged over the window: frames stop taking pointer events so drops reach the chat. */
const useDraggingFiles = () => {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const enter = (event: globalThis.DragEvent) => {
      if (hasFiles(event)) setDragging(true);
    };

    const leave = (event: globalThis.DragEvent) => {
      if (!event.relatedTarget) setDragging(false);
    };

    const end = () => setDragging(false);

    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', end);
    window.addEventListener('dragend', end);

    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', end);
      window.removeEventListener('dragend', end);
    };
  }, []);

  return dragging;
};

export const useFileDrop = (add: (files: File[]) => void, enabled: boolean) => {
  const { t } = useTranslation('assistant');
  const [over, setOver] = useState(false);
  const dragging = useDraggingFiles();

  return {
    over: enabled && over,
    dragging: enabled && dragging,
    onDragOver: (event: DragEvent) => {
      if (!enabled || !event.dataTransfer.types.includes('Files')) return;

      event.preventDefault();
      setOver(true);
    },
    onDragLeave: (event: DragEvent) => {
      const into = event.relatedTarget;

      if (!(into instanceof Node && event.currentTarget.contains(into))) setOver(false);
    },
    onDrop: (event: DragEvent) => {
      setOver(false);

      if (!enabled || !event.dataTransfer.files.length) return;

      event.preventDefault();
      add(filesOf(event.dataTransfer));
    },
    onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => {
      const files = enabled ? pastedFiles(event, t('attach.pasted', 'Pasted text')) : [];

      if (!files.length) return;

      event.preventDefault();
      add(files);
    },
  };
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
      className="relative mx-auto flex w-full max-w-3xl flex-col gap-1.5 rounded-2xl border border-border/70 bg-card/90 p-2 shadow-sm transition-all duration-200 focus-within:border-foreground/25 focus-within:bg-card focus-within:shadow-md"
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
        aria-label={t('composer.label', 'Message')}
        aria-autocomplete="list"
        aria-controls={listed ? MENTION_MENU_ID : undefined}
        aria-activedescendant={listed ? `${MENTION_MENU_ID}-${mentions.highlight}` : undefined}
        placeholder={placeholder}
        disabled={locked}
        value={draft.text}
        rows={roomy ? 4 : 2}
        maxLength={ASSISTANT_TEXT_MAX}
        className={cn('max-h-48 min-h-14', roomy && 'min-h-24')}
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
      <div className="flex min-w-0 items-center gap-0.5">
        {!minimal && <AttachButton attachments={draft.attachments} disabled={locked} />}
        {picks && <PickButton picker={draft.picker} disabled={locked} />}
        <span className="flex-1" />
        {model && agentName === null && !locked && <ModelPicker state={model} disabled={busy} />}
        <SendButton busy={busy} canSend={draft.ready} onStop={onStop} />
      </div>
    </form>
  );
};

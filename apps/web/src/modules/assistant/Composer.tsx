import {
  ASSISTANT_TEXT_MAX,
  type AssistantAttachment,
  type AssistantMention,
  type AssistantPage,
  type AssistantSelection,
} from '@erxes/core-contract';
import { IconPlayerStopFilled, IconSend2 } from '@tabler/icons-react';
import { Button, cn, IconTip, Textarea } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { takeComposerFocus } from './assistantState';
import { AttachButton, AttachmentTray, PickButton, PickHint } from './ComposerAttachments';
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

const useDraft = (
  canSend: boolean,
  page: AssistantPage | null,
  attachments: Attachments,
  onSend: (message: ComposerMessage) => void,
) => {
  const [text, setText] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mentions = useComposerMentions({ body: text, setBody: setText, textarea });
  const picker = usePagePicker();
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
  roomy: boolean;
  model: ModelRunState;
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
  instruction?: string;
  modes?: React.ReactNode;
  renderFrame?: (form: React.ReactNode, fill: ((prompt: string) => void) | null) => React.ReactNode;
}

const MessageField = ({
  draft,
  props,
  locked,
  placeholder,
  limit,
  tooLong,
}: {
  draft: ReturnType<typeof useDraft>;
  props: ComposerProps;
  locked: boolean;
  placeholder: string;
  limit: number;
  tooLong: boolean;
}) => {
  const { t } = useTranslation('assistant');
  const { open, attachments, minimal, busy, onStop, roomy } = props;
  const { mentions, textarea } = draft;
  const { onPaste } = useFileDrop(attachments.add, !locked && !minimal);
  const listed = mentions.open && mentions.options.length > 0;

  useEffect(() => {
    if (open && takeComposerFocus()) textarea.current?.focus();
  }, [open, textarea]);

  return (
    <Textarea
      ref={textarea}
      variant="ghost"
      text={props.modes ? 'composer' : 'default'}
      aria-label={t('composer.label', 'Message')}
      aria-autocomplete="list"
      aria-controls={listed ? MENTION_MENU_ID : undefined}
      aria-activedescendant={listed ? `${MENTION_MENU_ID}-${mentions.highlight}` : undefined}
      placeholder={placeholder}
      disabled={locked}
      value={draft.text}
      rows={roomy && !props.modes ? 4 : 2}
      maxLength={limit}
      className={cn(
        'max-h-48 min-h-14 resize-none',
        roomy && !props.modes && 'min-h-24',
        props.modes && 'field-sizing-content min-h-16',
      )}
      onPaste={onPaste}
      onChange={(event) => {
        draft.setText(event.target.value);

        if (!minimal) mentions.onType(event.target.value, event.target.selectionStart);
      }}
      onBlur={() => setTimeout(mentions.close, 150)}
      onKeyDown={(event) => {
        if (!tooLong && (minimal || !mentions.onKeyDown(event)))
          composerKey(event, busy ? onStop : null, draft.send);
      }}
    />
  );
};

/** The message box; talking to a plugin's agent (`agentName`), the agent's plugin picks the model. */
export const Composer = (props: ComposerProps) => {
  const {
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
    instruction = '',
    modes,
  } = props;

  const { t } = useTranslation('assistant');
  const shownBlock = blockShown ? null : block;
  const defaultPlaceholder = usePlaceholder(shownBlock, agentName);

  const placeholder =
    shownBlock === null && customPlaceholder !== undefined ? customPlaceholder : defaultPlaceholder;

  const locked = block !== null;

  const draft = useDraft(!busy && !locked, page, attachments, (message) =>
    onSend({ ...message, text: instruction + message.text }),
  );

  const limit = ASSISTANT_TEXT_MAX - instruction.length;
  const tooLong = draft.text.length > limit;

  const form = (
    <form
      className={cn(
        'relative mx-auto flex w-full max-w-3xl flex-col gap-1.5 rounded-2xl border border-border/70 bg-card/90 p-2 shadow-sm transition-all duration-200 focus-within:border-foreground/25 focus-within:bg-card focus-within:shadow-md',
        modes &&
          'gap-3 rounded-3xl border-transparent bg-white/75 p-3 shadow-2xl shadow-chart-700/15 backdrop-blur-2xl focus-within:border-transparent focus-within:bg-white/90 focus-within:shadow-2xl sm:p-4 dark:bg-chart-950/70 dark:shadow-black/40 dark:focus-within:bg-chart-950/85',
      )}
      onSubmit={(event) => {
        event.preventDefault();

        if (!tooLong) draft.send();
      }}
    >
      {modes}
      {!minimal && <MentionMenu mentions={draft.mentions} />}
      {page && <PageContextChip page={page} onRemove={onHidePage} />}
      <PickHint picker={draft.picker} />
      <AttachmentTray attachments={draft.attachments} picker={draft.picker} />
      <MessageField
        draft={draft}
        props={props}
        locked={locked}
        placeholder={placeholder}
        limit={limit}
        tooLong={tooLong}
      />
      {tooLong && (
        <p role="alert" className="text-sm text-destructive">
          {t('composer.limit', 'Maximum {{count}} characters', { count: limit })}
        </p>
      )}
      <div className="flex min-w-0 items-center gap-0.5">
        {!minimal && (
          <>
            <AttachButton attachments={draft.attachments} disabled={locked} />
            {!modes && <PickButton picker={draft.picker} disabled={locked} />}
          </>
        )}
        <span className="flex-1" />
        {agentName === null && !locked && <ModelPicker state={model} disabled={busy} />}
        <SendButton busy={busy} canSend={draft.ready && !tooLong} onStop={onStop} />
      </div>
    </form>
  );

  if (!props.renderFrame) return form;

  const fill = (prompt: string) => {
    draft.setText(prompt);
    draft.textarea.current?.focus();
  };

  return props.renderFrame(form, draft.text ? null : fill);
};

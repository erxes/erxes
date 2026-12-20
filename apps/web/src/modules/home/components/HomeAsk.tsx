import { IconArrowUp, IconClock, IconLock } from '@tabler/icons-react';
import { Button, Textarea } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AssistantAvatar } from '~/modules/assistant/AssistantAvatar';
import { GENERAL } from '~/modules/assistant/EmptyState';
import { useAskAssistant } from '~/modules/assistant/useAskAssistant';
import { HOME_NS } from '../i18n';

/**
 * The member's own assistant, first on the page. A question under the box asks with one click;
 * what they type opens as a new chat too.
 */
export const HomeAsk = () => {
  const { t } = useTranslation(HOME_NS);
  const { t: assistantT } = useTranslation('assistant');
  const ask = useAskAssistant();
  const [text, setText] = useState('');

  if (!ask) return null;

  const send = () => {
    const question = text.trim();

    if (!question) return;

    ask(question);
    setText('');
  };

  const chips = [
    ...GENERAL.map(([key, fallback, Glyph]) => ({ label: assistantT(key, fallback), Glyph })),
    { label: t('ask.routine'), Glyph: IconClock },
  ];

  return (
    <div className="flex flex-col gap-2">
      <AskForm text={text} onText={setText} onSend={send} />
      <ul className="flex flex-wrap gap-2" aria-label={t('ask.suggestions')}>
        {chips.map(({ label, Glyph }) => (
          <li key={label}>
            <Button variant="outline" size="sm" onClick={() => ask(label)}>
              <Glyph />
              {label}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
};

const AskForm = ({
  text,
  onText,
  onSend,
}: {
  text: string;
  onText: (text: string) => void;
  onSend: () => void;
}) => {
  const { t } = useTranslation(HOME_NS);

  return (
    <form
      className="flex flex-col gap-1 rounded-xl border bg-card p-3 shadow-xs focus-within:border-primary/50"
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <div className="flex items-start gap-2">
        <AssistantAvatar size={28} state="idle" />
        <Textarea
          variant="ghost"
          className="resize-none"
          rows={2}
          aria-label={t('ask.label')}
          placeholder={t('ask.placeholder')}
          value={text}
          onChange={(event) => onText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSend();
            }
          }}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <IconLock aria-hidden className="size-3" />
          {t('ask.private')}
        </p>
        <Button type="submit" size="icon" aria-label={t('ask.send')} disabled={!text.trim()}>
          <IconArrowUp />
        </Button>
      </div>
    </form>
  );
};

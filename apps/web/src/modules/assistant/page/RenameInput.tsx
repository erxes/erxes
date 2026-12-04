import type { AssistantThread } from '@erxes/core-contract';
import { Input } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { threadTitle } from '../useThread';

/** A chat's title, renamed in place: Enter or leaving saves, Escape keeps the old one. */
export const RenameInput = ({
  thread,
  onDone,
  onSave,
}: {
  thread: AssistantThread;
  onDone: () => void;
  onSave: (title: string) => void;
}) => {
  const { t } = useTranslation('assistant');
  const [title, setTitle] = useState(() => threadTitle(thread, t));
  const input = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);

  useEffect(() => input.current?.select(), []);

  return (
    <Input
      ref={input}
      aria-label={t('title-label', 'Title')}
      value={title}
      maxLength={120}
      className="h-8"
      onChange={(event) => setTitle(event.target.value)}
      onBlur={() => {
        const next = title.trim();

        if (!cancelled.current && next && next !== thread.title) onSave(next);

        onDone();
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;

        if (event.key === 'Escape') cancelled.current = true;

        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
      }}
    />
  );
};

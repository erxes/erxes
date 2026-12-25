import type { ChatMessage } from '@erxes/core-contract';
import { Button, Textarea } from 'erxes-ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useMessageActions } from './useChat';

/** A message's words while its writer changes them. */
export const EditBox = ({ message, onDone }: { message: ChatMessage; onDone: () => void }) => {
  const { t } = useTranslation('chat');
  const { edit } = useMessageActions();
  // The box starts with the message's words and keeps its own; save reads them.
  const box = useRef<HTMLTextAreaElement>(null);

  // Editing starts with the caret at the end of the words being edited.
  useEffect(() => {
    const element = box.current;

    element?.focus();
    element?.setSelectionRange(element.value.length, element.value.length);
  }, []);

  const save = () => {
    const body = box.current?.value ?? message.body;

    if (!body.trim() || body === message.body) {
      onDone();

      return;
    }

    edit.mutate({ id: message.id, body }, { onSuccess: onDone });
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-background p-2 shadow-xs">
      <Textarea
        ref={box}
        variant="ghost"
        defaultValue={message.body}
        aria-label={t('edit', 'Edit message')}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onDone();

          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            save();
          }
        }}
      />
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-muted-foreground">
          {t('edit-hint', 'Enter to save, Esc to cancel')}
        </span>
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t('cancel', 'Cancel')}
        </Button>
        <Button size="sm" disabled={edit.isPending} onClick={save}>
          {t('save', 'Save')}
        </Button>
      </div>
    </div>
  );
};

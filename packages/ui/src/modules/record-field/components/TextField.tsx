import { Input } from 'erxes-ui/components/input';
import { TextOverflowTooltip } from 'erxes-ui/components/text-overflow';
import { Textarea } from 'erxes-ui/components/textarea';
import { PopoverScoped } from 'erxes-ui/modules/hotkey/components/PopoverScoped';
import { RecordTableInlineCell } from 'erxes-ui/modules/record-table/components/RecordTableCellInline';
import React, { use, useState } from 'react';
import { useTranslation } from 'react-i18next';

type TextFieldProps = React.ComponentProps<typeof RecordTableInlineCell.Trigger> & {
  placeholder?: string;
  value: string;
  scope?: string;
  onValueChange?: (value: string) => void;
  onSave?: (value: string) => void;
  // Starts with the editor open, e.g. the first field of a new record.
  defaultOpen?: boolean;
  /** Text of several lines: Enter starts a new one, and Ctrl or ⌘ Enter saves. */
  multiline?: boolean;
};

/**
 * A text value in a table cell or panel row that edits in a popover.
 * Enter or leaving it saves a change through `onSave`; Escape drops it.
 */
export const TextField = ({
  ref,
  placeholder,
  value,
  scope,
  onSave,
  onValueChange,
  defaultOpen = false,
  multiline = false,
  variant = 'input',
  children,
  ...props
}: TextFieldProps) => {
  const { t } = useTranslation('ui', { keyPrefix: 'field' });
  const [isOpen, setIsOpen] = useState(defaultOpen);
  // The draft while the editor is open; opening it starts from the saved value.
  const [editingValue, setEditingValue] = useState(value);
  const shown = isOpen ? editingValue : value;

  /** Saves a changed text value and closes the inline editor. */
  const handleAction = (e?: React.SubmitEvent) => {
    e?.preventDefault();

    if (editingValue !== value) onSave?.(editingValue);
    setIsOpen(false);
  };

  /** Submits on Enter; Escape is handled by the popover before dismissal. */
  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Enter while an IME composes picks a candidate; over several lines it starts the next one.
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;

    if (multiline && !e.ctrlKey && !e.metaKey) return;

    e.preventDefault();
    handleAction();
  };

  const editor = {
    'aria-labelledby': use(RecordTableInlineCell.LabelledBy),
    placeholder,
    value: editingValue,
    onChange: ({ target }: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setEditingValue(target.value);
      onValueChange?.(target.value);
    },
    onKeyDown: handleKeyDown,
  };

  return (
    <PopoverScoped
      modal={false}
      scope={scope}
      open={isOpen}
      onOpenChange={(open, details) => {
        // Escape drops the draft instead of saving it.
        if (details?.reason === 'escape-key') {
          setEditingValue(value);
          setIsOpen(false);

          return;
        }

        setIsOpen(open);

        if (open) {
          setEditingValue(value);
        } else if (editingValue !== value) {
          onSave?.(editingValue);
        }
      }}
    >
      <RecordTableInlineCell.Trigger variant={variant} empty={!value} {...props} ref={ref}>
        {children}
        {shown ? (
          <TextOverflowTooltip value={shown} />
        ) : (
          // Part of the name after the label ("Position Empty"), as the eye reads it.
          <span className="truncate">{placeholder}</span>
        )}
      </RecordTableInlineCell.Trigger>
      <RecordTableInlineCell.Content render={<form onSubmit={handleAction} />}>
        {multiline ? <Textarea variant="ghost" {...editor} /> : <Input {...editor} />}
        <button type="submit" className="sr-only">
          {t('save', 'Save')}
        </button>
      </RecordTableInlineCell.Content>
    </PopoverScoped>
  );
};

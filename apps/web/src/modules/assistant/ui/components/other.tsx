import { IconArrowRight, IconPencil } from '@tabler/icons-react';
import { Button, Input } from 'erxes-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const OTHER = '\u0000other';

interface Option {
  value: string;
}

interface OtherArgs<T extends Option> {
  enabled: boolean;
  options: readonly T[];
  picked: readonly string[];
  multiple: boolean;
  oneTap: boolean;
  disabled: boolean;
  setValue: (values: string[]) => void;
  submit: ((label: string) => void) | undefined;
}

const OtherField = ({
  text,
  oneTap,
  disabled,
  onText,
  onSend,
}: {
  text: string;
  oneTap: boolean;
  disabled: boolean;
  onText: (text: string) => void;
  onSend: () => void;
}) => {
  const { t } = useTranslation('assistant');
  const placeholder = t('ui.other-placeholder', 'Write your own');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  return (
    <div className="flex items-center gap-2">
      <Input
        ref={input}
        value={text}
        disabled={disabled}
        maxLength={200}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !oneTap) return;

          event.preventDefault();
          onSend();
        }}
      />
      {oneTap && (
        <Button
          size="icon"
          aria-label={t('ui.other-send', 'Send')}
          disabled={disabled || !text.trim()}
          onClick={onSend}
        >
          <IconArrowRight />
        </Button>
      )}
    </div>
  );
};

export const useOther = <T extends Option>(args: OtherArgs<T>) => {
  const { t } = useTranslation('assistant');
  const known = new Set(args.options.map((option) => option.value));
  const fixed = args.picked.filter((value) => known.has(value));
  const written = args.picked.find((value) => !known.has(value)) ?? '';
  const [open, setOpen] = useState(written !== '');
  const [text, setText] = useState(written);

  if (!args.enabled) return null;

  const write = (next: string, base: readonly string[] = fixed) => {
    setText(next);
    args.setValue([...(args.multiple ? base : []), ...(next.trim() ? [next.trim()] : [])]);
  };

  return {
    option: { value: OTHER, label: t('ui.other', 'Other'), icon: IconPencil },
    picked: open ? [...fixed, OTHER] : fixed,
    pick: (values: string[]) => {
      const opened = values.includes(OTHER);
      const base = values.filter((value) => value !== OTHER);

      setOpen(opened);

      if (opened) write(text, base);
      else args.setValue(base);

      return opened;
    },
    field: open ? (
      <OtherField
        text={text}
        oneTap={args.oneTap}
        disabled={args.disabled}
        onText={(next) => write(next)}
        onSend={() => {
          if (text.trim()) args.submit?.(text.trim());
        }}
      />
    ) : null,
  };
};

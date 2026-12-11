import { BROADCAST_PLACEHOLDERS, type BroadcastPlaceholder } from '@erxes/core-contract';
import { type ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { EmailNode } from '~/modules/email/emailDocument';
import { EmailEditor, type EmailEditorHandle } from '~/modules/email/EmailEditor';
import { LabelRow } from './PlaceholderMenu';

export const MessageEditor = ({
  value,
  onChange,
  label,
  actions,
}: {
  value: EmailNode | null;
  onChange: (content: EmailNode) => void;
  label: string;
  actions?: ReactNode;
}) => {
  const { t } = useTranslation('broadcasts');
  const editor = useRef<EmailEditorHandle>(null);

  const fieldOf = (name: BroadcastPlaceholder) => ({
    id: name,
    label: t(`placeholder.${name}`, name),
  });

  return (
    <fieldset aria-label={label} className="min-w-0 space-y-1.5">
      <LabelRow label={label} onPick={(name) => editor.current?.insertField(fieldOf(name))}>
        {actions}
      </LabelRow>
      <EmailEditor
        ref={editor}
        label={label}
        value={value}
        onChange={onChange}
        fields={BROADCAST_PLACEHOLDERS.map(fieldOf)}
      />
    </fieldset>
  );
};

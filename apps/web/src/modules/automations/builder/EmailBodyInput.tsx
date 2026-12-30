import { cn } from 'erxes-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';
import { type EmailNode, sameDocument, toEmailDocument } from '~/modules/email/emailDocument';
import { EmailEditor, type EmailEditorHandle } from '~/modules/email/EmailEditor';
import { TemplatePicker } from '~/modules/email/TemplatePicker';
import type { ActionInputProps } from './actionFieldSelects';
import { InsertData } from './DataPicker';
import { isInsertable } from './dataSources';
import { emailBodyDocument, fieldOf, itemsTable, templateDocument } from './emailBody';
import { useDataDrop } from './useDataDrop';

const useBodyDraft = ({
  value,
  dataFields,
  onChange,
}: Pick<ActionInputProps, 'value' | 'dataFields' | 'onChange'>) => {
  const saved = emailBodyDocument(value, dataFields);
  const [draft, setDraft] = useState(saved);

  return {
    content: sameDocument(draft, saved) ? draft : saved,
    change: (next: EmailNode) => {
      setDraft(next);
      onChange(toEmailDocument(next));
    },
  };
};

export const EmailBodyInput = (props: ActionInputProps) => {
  const { field, disabled, subject, dataFields } = props;
  const { t } = useTranslation('broadcasts');
  const { organization } = useSession();
  const editor = useRef<EmailEditorHandle>(null);
  const [picking, setPicking] = useState(false);
  const { content, change } = useBodyDraft(props);

  const insert = (path: string, at?: Range | null) => {
    const table = itemsTable(path, dataFields);

    if (table) editor.current?.insertTable(table, at);
    else editor.current?.insertField(fieldOf(path, dataFields), at);
  };

  const {
    dropping,
    handlers: { onDrop, ...handlers },
  } = useDataDrop(insert, disabled);

  const applyTemplate = (template: EmailNode) =>
    change(
      templateDocument(template, {
        subject,
        organization: organization.name,
        fields: dataFields,
        nameOf: (name) => t(`placeholder.${name}`, name),
      }),
    );

  return (
    <fieldset
      aria-label={field.label}
      {...handlers}
      onDropCapture={onDrop}
      className={cn('min-w-0 rounded-md transition', dropping && 'shadow-focus')}
    >
      <EmailEditor
        ref={editor}
        label={field.label}
        value={content}
        onChange={change}
        disabled={disabled}
        fields={dataFields
          .filter((item) => isInsertable(item) && !item.items)
          .map(({ path, label }) => ({ id: path, label }))}
      >
        {!disabled && (
          <div className="flex items-center justify-end">
            <TemplatePicker content={content} onUse={applyTemplate} />
            <InsertData
              fields={dataFields}
              subject={subject}
              onPick={insert}
              open={picking}
              onOpenChange={setPicking}
            />
          </div>
        )}
      </EmailEditor>
    </fieldset>
  );
};

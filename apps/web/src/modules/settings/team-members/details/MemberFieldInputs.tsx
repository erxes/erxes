import {
  DateField,
  usePhoneFormatter,
  PhoneInput,
  Popover,
  RecordTableInlineCell,
  Textarea,
  TextField,
  useToast,
  PanelFieldTrigger,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEmptyText } from '~/modules/side-panel/details/ContactDetailFields';

export const MEMBER_PANEL_SCOPE = 'team-member-panel';

export const MemberPanelTextField = ({
  scope,
  value,
  disabled,
  onSave,
}: {
  scope: string;
  value: string;
  disabled?: boolean;
  onSave: (value: string) => void;
}) => (
  <TextField
    scope={`${MEMBER_PANEL_SCOPE}.${scope}`}
    value={value}
    placeholder={useEmptyText()}
    variant="field"
    disabled={disabled}
    onSave={onSave}
  />
);

/** A `YYYY-MM-DD` date, saved as soon as a day is picked or typed. */
export const MemberDateField = ({
  scope,
  value,
  disabled,
  onSave,
}: {
  scope: string;
  value: string | null;
  disabled?: boolean;
  onSave: (date: string | null) => void;
}) => (
  <DateField
    scope={`${MEMBER_PANEL_SCOPE}.${scope}`}
    value={value}
    placeholder="YYYY/MM/DD"
    variant="field"
    disabled={disabled}
    onSave={onSave}
  />
);

/** Stored as `+<digits>`. */
export const MemberPhoneField = ({
  value,
  disabled,
  onSave,
}: {
  value: string;
  disabled?: boolean;
  onSave: (phone: string | null) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const { toast } = useToast();
  const formatPhoneNumber = usePhoneFormatter();
  const empty = useEmptyText();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(value);
  const [isValid, setIsValid] = useState(true);

  const save = () => {
    const digits = phone.replace(/\D/g, '');

    if (digits === value.replace(/\D/g, '')) return;

    if (digits && !isValid) {
      toast({ title: t('invalid-phone-number'), variant: 'destructive' });
      setPhone(value);

      return;
    }

    onSave(digits ? `+${digits}` : null);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);

    if (next) setPhone(value);
    else save();
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PanelFieldTrigger disabled={disabled} empty={!value}>
        {value ? formatPhoneNumber({ value: value.startsWith('+') ? value : `+${value}` }) : empty}
      </PanelFieldTrigger>
      <RecordTableInlineCell.Content>
        <PhoneInput
          value={phone}
          onChange={(next) => setPhone(next)}
          onEnter={() => handleOpenChange(false)}
          onValidationChange={setIsValid}
        />
      </RecordTableInlineCell.Content>
    </Popover>
  );
};

/** Saved on blur or Enter; Escape puts back the saved text. */
export const MemberDescriptionField = ({
  value,
  disabled,
  onSave,
}: {
  value: string;
  disabled?: boolean;
  onSave: (description: string) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const empty = useEmptyText();
  const [description, setDescription] = useState(value);
  const [prevValue, setPrevValue] = useState(value);

  if (value !== prevValue) {
    setPrevValue(value);
    setDescription(value);
  }

  return (
    <Textarea
      value={description}
      disabled={disabled}
      aria-label={t('description')}
      placeholder={empty}
      variant="flat"
      text="sm"
      className="min-h-20"
      onChange={(event) => setDescription(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setDescription(value);

        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (description !== value) onSave(description);
      }}
    />
  );
};

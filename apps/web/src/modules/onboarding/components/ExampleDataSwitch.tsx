import { IconDatabase, IconInfoCircle } from '@tabler/icons-react';
import { IconTip, Switch } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ONBOARDING_NS } from '../i18n';

export const ExampleDataSwitch = ({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const id = useId();

  return (
    <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2.5 text-sm">
      <IconDatabase className="size-4 text-muted-foreground" />
      <label htmlFor={id} className="flex-1 cursor-pointer font-medium">
        {label}
      </label>
      <IconTip label={t('example-data-tip')}>
        <button
          type="button"
          aria-label={t('example-data-tip')}
          className="rounded-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <IconInfoCircle className="size-4" />
        </button>
      </IconTip>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
};

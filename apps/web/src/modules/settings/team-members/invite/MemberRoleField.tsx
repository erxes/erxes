import { Label, Select } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useInviteRoles } from '../../roles/useRoles';

export const MemberRoleField = ({
  role,
  onChange,
}: {
  role: string;
  onChange: (role: string) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const { choices } = useInviteRoles();
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t('role')}</Label>
      <Select value={role} onValueChange={onChange}>
        <Select.Trigger id={id} className="w-full">
          <Select.Value placeholder={t('choose-role')} />
        </Select.Trigger>
        <Select.Content>
          {choices.map((choice) => (
            <Select.Item key={choice.key} value={choice.key}>
              {choice.name}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
      {!choices.length && <p className="text-sm text-muted-foreground">{t('no-roles')}</p>}
    </div>
  );
};

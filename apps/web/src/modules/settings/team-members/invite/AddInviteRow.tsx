import { IconPlus } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useInviteRoles } from '../../roles/useRoles';
import { inviteRow, type IUserEntry } from './inviteSchema';

export const AddInviteRowButton = ({
  append,
}: {
  append: (entry: IUserEntry | IUserEntry[]) => void;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });

  const { defaultRole } = useInviteRoles();

  return (
    <>
      <Button variant="secondary" onClick={() => append(inviteRow(defaultRole))}>
        <IconPlus />
        {t('add-invite')}
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          append([inviteRow(defaultRole), inviteRow(defaultRole), inviteRow(defaultRole)])
        }
      >
        <IconPlus />
        {t('add-multiple-invites')}
      </Button>
    </>
  );
};

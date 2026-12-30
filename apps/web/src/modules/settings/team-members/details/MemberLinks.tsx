import type { User } from '@erxes/core-contract';
import { IconExternalLink } from '@tabler/icons-react';
import { buttonVariants, PanelField, PanelSection } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { USER_LINK_FIELDS } from '../constants';
import { useMemberPermissions, useTeamMemberEdit } from '../useTeamMembers';
import { MemberPanelTextField } from './MemberFieldInputs';

const toLinkUrl = (linkField: string, value: string) => {
  const trimmed = value.trim();

  if (linkField === 'discord' && /^\d{17,19}$/.test(trimmed)) {
    return `https://discord.com/users/${trimmed}`;
  }

  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

/** The member's profiles elsewhere, each with a link that opens it. */
export const MemberLinks = ({ user }: { user: User }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const edit = useTeamMemberEdit();
  const permissions = useMemberPermissions(user);

  return (
    <PanelSection title={t('links', 'Links')}>
      {USER_LINK_FIELDS.map((field) => {
        const value = user.links[field.name] ?? '';

        return (
          <PanelField key={field.name} icon={field.Icon} label={field.label} empty={!value}>
            <div className="flex items-center gap-1">
              <MemberPanelTextField
                scope={`${user.id}.links.${field.name}`}
                value={value}
                disabled={!permissions?.canEdit}
                onSave={(next) =>
                  edit.mutate({ id: user.id, links: { [field.name]: next || null } })
                }
              />
              {value && (
                <a
                  href={toLinkUrl(field.name, value)}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: 'ghost', size: 'icon' })}
                  aria-label={`${t('visit-link', 'Open link')}: ${field.label}`}
                  title={t('visit-link', 'Open link')}
                >
                  <IconExternalLink aria-hidden="true" />
                </a>
              )}
            </div>
          </PanelField>
        );
      })}
    </PanelSection>
  );
};

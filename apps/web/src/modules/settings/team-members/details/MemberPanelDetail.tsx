import type { User } from '@erxes/core-contract';
import {
  IconAt,
  IconCalendar,
  IconCalendarPlus,
  IconHash,
  IconId,
  IconMail,
  IconPhone,
  IconShieldHalf,
  IconUser,
} from '@tabler/icons-react';
import {
  FullNameField,
  FullNameValue,
  PanelField,
  PanelFieldTrigger,
  PanelSection,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { nameParts } from '../record/TeamMemberColumns';
import { TeamMemberRoleSelect } from '../record/TeamMemberRoleSelect';
import { useMemberPermissions, useTeamMemberEdit } from '../useTeamMembers';
import {
  MEMBER_PANEL_SCOPE,
  MemberDateField,
  MemberDescriptionField,
  MemberPanelTextField,
  MemberPhoneField,
} from './MemberFieldInputs';
import { MemberLinks } from './MemberLinks';

/** Edits a member's name where it heads the record, as a customer's is edited. */
export const MemberPanelName = ({ user }: { user: User }) => {
  const edit = useTeamMemberEdit();
  const { firstName, lastName } = nameParts(user);

  return (
    <FullNameField
      key={user.id}
      scope={`${MEMBER_PANEL_SCOPE}.${user.id}.name`}
      firstName={firstName}
      lastName={lastName}
      onValueChange={(nextFirstName, nextLastName) => {
        if (nextFirstName !== firstName || nextLastName !== lastName) {
          edit.mutate({
            id: user.id,
            firstName: nextFirstName || null,
            middleName: null,
            lastName: nextLastName || null,
          });
        }
      }}
    >
      <PanelFieldTrigger variant="title">
        <FullNameValue />
      </PanelFieldTrigger>
    </FullNameField>
  );
};

/** Email, phone, username, short name, employee id and code. */
const MemberContactFields = ({ user }: { user: User }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const edit = useTeamMemberEdit();
  const permissions = useMemberPermissions(user);
  const { id } = user;
  const readOnly = !permissions?.canEdit;

  return (
    <>
      <PanelField icon={IconMail} label={t('email')}>
        <MemberPanelTextField
          scope={`${id}.email`}
          value={user.email ?? ''}
          disabled={!permissions?.canEditEmail}
          // Whoever signs in keeps an email; a member who doesn't may clear theirs.
          onSave={(email) =>
            (email.trim() || !user.canSignIn) && edit.mutate({ id, email: email.trim() || null })
          }
        />
      </PanelField>
      <PanelField icon={IconPhone} label={t('phone')}>
        <MemberPhoneField
          key={`${id}.${user.phone ?? ''}`}
          value={user.phone ?? ''}
          disabled={readOnly}
          onSave={(phone) => edit.mutate({ id, phone })}
        />
      </PanelField>
      <PanelField icon={IconAt} label={t('username')} empty={!user.username}>
        <MemberPanelTextField
          scope={`${id}.username`}
          value={user.username ?? ''}
          disabled={readOnly}
          onSave={(username) => username.trim() && edit.mutate({ id, username: username.trim() })}
        />
      </PanelField>
      <PanelField icon={IconUser} label={t('short-name')} empty={!user.shortName}>
        <MemberPanelTextField
          scope={`${id}.shortName`}
          value={user.shortName ?? ''}
          disabled={readOnly}
          onSave={(shortName) => edit.mutate({ id, shortName: shortName || null })}
        />
      </PanelField>
      <PanelField icon={IconId} label={t('employeeId')} empty={!user.employeeId}>
        <MemberPanelTextField
          scope={`${id}.employeeId`}
          value={user.employeeId ?? ''}
          disabled={readOnly}
          onSave={(employeeId) => edit.mutate({ id, employeeId: employeeId || null })}
        />
      </PanelField>
      <PanelField icon={IconHash} label={t('code', 'Code')} empty={!user.code}>
        <MemberPanelTextField
          scope={`${id}.code`}
          value={user.code ?? ''}
          disabled={readOnly}
          onSave={(code) => edit.mutate({ id, code: code || null })}
        />
      </PanelField>
    </>
  );
};

/** The member's role and own fields, their description and links, each edited in place. */
export const MemberPanelDetail = ({ user }: { user: User }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'team-member' });
  const { t: sectionT } = useTranslation('common', { keyPrefix: 'side-panel' });
  const edit = useTeamMemberEdit();
  const permissions = useMemberPermissions(user);
  const { id } = user;
  const readOnly = !permissions?.canEdit;

  return (
    <>
      <PanelSection title={sectionT('general', 'General')}>
        <PanelField icon={IconShieldHalf} label={t('role')}>
          <TeamMemberRoleSelect panel user={user} />
        </PanelField>
        <MemberContactFields user={user} />
        <PanelField icon={IconCalendar} label={t('birthday')} empty={!user.birthDate}>
          <MemberDateField
            scope="birth-date"
            value={user.birthDate}
            disabled={readOnly}
            onSave={(birthDate) => edit.mutate({ id, birthDate })}
          />
        </PanelField>
        <PanelField icon={IconCalendarPlus} label={t('joined-date')} empty={!user.workStartedDate}>
          <MemberDateField
            scope="joined-date"
            value={user.workStartedDate}
            disabled={readOnly}
            onSave={(workStartedDate) => edit.mutate({ id, workStartedDate })}
          />
        </PanelField>
      </PanelSection>
      <PanelSection title={t('description')}>
        {/* The text lines up with the section's title; the box shows under the pointer. */}
        <div className="-mx-3">
          <MemberDescriptionField
            value={user.description ?? ''}
            disabled={readOnly}
            onSave={(description) => edit.mutate({ id, description: description || null })}
          />
        </div>
      </PanelSection>
      <MemberLinks user={user} />
    </>
  );
};

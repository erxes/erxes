import type { User } from '@erxes/core-contract';
import { isApiError } from '@erxes/core-contract/client';
import { IconMail, IconMessage, IconPhone, IconUser } from '@tabler/icons-react';
import {
  Button,
  type MemberCardProps,
  memberName,
  Skeleton,
  useOpenRecord,
  usePhoneFormatter,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { QueryState } from '~/components/QueryState';
import { useSession } from '~/modules/auth/session';
import { useMessageMember } from '~/modules/chat/useMessageMember';
import { useRoleAccess } from '../../roles/useRoles';
import { MemberAvatar } from '../record/TeamMemberColumns';
import { useTeamMember } from '../useTeamMembers';

/** What a member's name opens anywhere in erxes: who they are, Message and Open profile. */
export const MemberCard = ({ memberId, onClose }: MemberCardProps) => {
  const { t } = useTranslation('common', { keyPrefix: 'member-card' });
  const query = useTeamMember(memberId);

  if (isApiError(query.error, 'NOT_FOUND')) {
    return <p className="text-sm text-muted-foreground">{t('not-found', 'Member not found')}</p>;
  }

  return (
    <QueryState query={query} loading={<Skeleton className="h-24 w-full" />}>
      {(member) => <MemberFacts member={member} onClose={onClose} />}
    </QueryState>
  );
};

const MemberFacts = ({ member, onClose }: { member: User; onClose: () => void }) => {
  const { t } = useTranslation('common', { keyPrefix: 'member-card' });
  const { open } = useOpenRecord();
  const { roleName } = useRoleAccess();
  const message = useMessageMember();
  const formatPhone = usePhoneFormatter();
  const { user: me } = useSession();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <MemberAvatar user={member} className="size-10 flex-none" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{memberName(member)}</p>
          <p className="truncate text-sm text-muted-foreground">{roleName(member.role)}</p>
        </div>
      </div>
      {(member.email || member.phone) && (
        <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {member.email && (
            <a
              href={`mailto:${member.email}`}
              className="flex min-w-0 items-center gap-2 hover:text-foreground"
            >
              <IconMail className="size-4 flex-none" aria-hidden="true" />
              <span className="truncate">{member.email}</span>
            </a>
          )}
          {member.phone && (
            <a
              href={`tel:${member.phone}`}
              className="flex min-w-0 items-center gap-2 hover:text-foreground"
            >
              <IconPhone className="size-4 flex-none" aria-hidden="true" />
              <span className="truncate">{formatPhone({ value: member.phone })}</span>
            </a>
          )}
        </div>
      )}
      <div className="flex gap-2">
        {member.id !== me.id && member.status !== 'disabled' && (
          <Button
            variant="secondary"
            className="flex-1"
            disabled={message.isPending}
            onClick={() => message.mutate(member.id, { onSuccess: onClose })}
          >
            <IconMessage />
            {t('message', 'Message')}
          </Button>
        )}
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => {
            onClose();
            open({ contentType: 'core:user', contentId: member.id });
          }}
        >
          <IconUser />
          {t('open-profile', 'Open profile')}
        </Button>
      </div>
    </div>
  );
};

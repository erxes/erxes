import { IconRobot } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/utils';

/** An agent or a plugin's bot on the team: an AI employee, not a person. */
export const isAiMember = (member: { kind?: string | null }) =>
  Boolean(member.kind) && member.kind !== 'member';

/** An AI employee's robot, in place of initials; "AI employee" on hover. */
export const AiMark = ({ className }: { className?: string }) => {
  const { t } = useTranslation('ui', { keyPrefix: 'member' });
  const label = t('ai-employee', 'AI employee');

  return (
    <IconRobot
      title={label}
      aria-label={label}
      className={cn('size-3.5 shrink-0 text-info', className)}
    />
  );
};

import { useState } from 'react';
import { Popover } from '../../components/popover';
import { Skeleton } from '../../components/skeleton';
import { cn } from '../../lib/utils';
import { hostComponent } from '../../utils/host-component';
import { type MemberQueries, memberName, useMembersById } from '../pickers/members';
import { useOpenRecord } from './openRecord';
import { RECORD_CHIP, RecordFace } from './RecordChip';

/** The content type core's side panel opens team members as. */
export const MEMBER_CONTENT_TYPE = 'core:user';

/** What the card on a member's name is given. */
export interface MemberCardProps {
  memberId: string;
  /** Closes the card, once one of its buttons opened something. */
  onClose: () => void;
}

const card = hostComponent<MemberCardProps>(<Skeleton className="h-24 w-full" />);

/** Registers the card a member's name opens. Web calls it at startup; plugins don't. */
export const setMemberCard = card.set;

/**
 * A team member as a chip: their avatar and name.
 * Inside erxes, clicking it shows who they are, with Message and Open profile, since most often
 * you want to reach them; elsewhere it is only the name. `members` is `memberQueries` from
 * `@erxes/core-contract/client`.
 */
export const MemberLink = ({ memberId, members }: { memberId: string; members: MemberQueries }) => {
  const { canOpen } = useOpenRecord();
  const [open, setOpen] = useState(false);
  const member = useMembersById([memberId], members).get(memberId);

  if (!member) return <Skeleton radius="sm" className="h-7 w-28" />;

  const name = memberName(member);
  const face = <RecordFace name={name} avatarUrl={member.avatarUrl} linked={false} />;

  if (!canOpen) {
    return (
      <span title={name} className={RECORD_CHIP}>
        {face}
      </span>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <button
            type="button"
            title={name}
            aria-label={name}
            data-panel-inline=""
            className={cn(
              RECORD_CHIP,
              'cursor-pointer hover:bg-accent focus-visible:shadow-focus focus-visible:outline-hidden',
            )}
          />
        }
        // The row or cell around it has its own click.
        onClick={(event) => event.stopPropagation()}
      >
        {face}
      </Popover.Trigger>
      <Popover.Content align="start" aria-label={name}>
        <card.Host memberId={memberId} onClose={() => setOpen(false)} />
      </Popover.Content>
    </Popover>
  );
};

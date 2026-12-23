import type { AssistantThreadParticipant } from '@erxes/core-contract';
import { UserAvatar } from '~/components/UserAvatar';

/** Up to `max` of the people in a chat the team shares, as faces over each other. */
export const ParticipantFaces = ({
  people,
  max,
  className,
}: {
  people: AssistantThreadParticipant[];
  max: number;
  /** The size of each face. */
  className: string;
}) => (
  <span aria-hidden className="flex shrink-0 -space-x-1">
    {people.slice(0, max).map((person) => (
      <UserAvatar
        key={person.id}
        name={person.name}
        src={person.avatarUrl}
        ring="sm"
        size="sm"
        className={className}
      />
    ))}
  </span>
);

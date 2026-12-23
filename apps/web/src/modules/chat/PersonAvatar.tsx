import type { ChatPerson } from '@erxes/core-contract';
import type { ComponentProps } from 'react';
import { UserAvatar } from '~/components/UserAvatar';
import { AgentBloub, agentAppearance } from '~/modules/assistant/AgentBloub';
import { useAgents } from '~/modules/settings/agents/useTeamAgent';

/** An AI employee's own face, or the default one when the member may not see its look. */
const AgentFace = ({
  userId,
  size,
}: {
  userId: string;
  size: ComponentProps<typeof AgentBloub>['size'];
}) => {
  const agent = useAgents().data?.find((row) => row.userId === userId);

  return <AgentBloub appearance={agentAppearance(agent)} size={size} />;
};

/** Someone in chat: a member's picture, or an AI employee's face with no frame around it. */
export const PersonAvatar = ({
  person,
  face,
  className,
  ring,
}: {
  person: Pick<ChatPerson, 'id' | 'name' | 'email' | 'avatarUrl' | 'kind'>;
  /** The size of an AI employee's face, which comes in set sizes. */
  face: ComponentProps<typeof AgentBloub>['size'];
  /** The size of a member's picture. */
  className: string;
  ring?: ComponentProps<typeof UserAvatar>['ring'];
}) =>
  person.kind === 'agent' ? (
    <AgentFace userId={person.id} size={face} />
  ) : (
    <UserAvatar
      name={person.name ?? person.email ?? ''}
      src={person.avatarUrl}
      ring={ring}
      className={className}
    />
  );

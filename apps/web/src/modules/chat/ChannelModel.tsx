import type { ChatChannel } from '@erxes/core-contract';
import { EmployeeModel } from '~/modules/settings/agents/EmployeeModel';

/** The model of the AI employee a direct conversation is with; nothing in any other. */
export const ChannelModel = ({ channel }: { channel: ChatChannel }) => {
  const person = channel.kind === 'direct' ? channel.people[0] : undefined;

  return person?.kind === 'agent' && <EmployeeModel userId={person.id} />;
};

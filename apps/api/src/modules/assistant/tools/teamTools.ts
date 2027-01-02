import type { TeamScope } from './aiTeam';
import { delegateTask } from './delegateTask';
import { listAiTeam } from './listAiTeam';
import { readEmployeeSessions } from './readEmployeeSessions';
import { manageMyWorkflows, scheduleTask } from './scheduleTask';

interface Chat {
  actsAs: string | null;
  workId: string | null;
  background: boolean;
  channelId: string | null;
}

/** A member talks with the AI employee here: no record work and no @mention reply. */
export const talksWithEmployee = ({ actsAs, workId, background, channelId }: Chat) =>
  Boolean(actsAs) && !workId && (!background || channelId !== null);

/**
 * The member's assistant runs their AI team; an AI employee they talk with, its own workflows.
 * `member` is who the chat answers now.
 */
export const teamTools = (orgId: string, chat: Chat, member: TeamScope['member']) => {
  const team: TeamScope = { orgId, member };

  if (!chat.actsAs)
    return [listAiTeam(team), scheduleTask(team), delegateTask(team), readEmployeeSessions(team)];

  return talksWithEmployee(chat) ? [manageMyWorkflows(team, chat.actsAs)] : [];
};

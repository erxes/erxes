import { memberOf } from '~/http/auth';
import type { TeamScope } from './aiTeam';
import { delegateTask } from './delegateTask';
import { listAiTeam } from './listAiTeam';
import { readEmployeeSessions } from './readEmployeeSessions';
import { manageMyWorkflows, scheduleTask } from './scheduleTask';

interface Chat {
  userId: string;
  actsAs: string | null;
  workId: string | null;
  background: boolean;
}

/** A member talks with the AI employee here: no record work and no @mention reply. */
export const talksWithEmployee = ({ actsAs, workId, background }: Chat) =>
  Boolean(actsAs) && !workId && !background;

/** The member's assistant runs their AI team; an AI employee they talk with, its own workflows. */
export const teamTools = (orgId: string, chat: Chat) => {
  const team: TeamScope = { orgId, member: () => memberOf(orgId, chat.userId) };

  if (!chat.actsAs)
    return [listAiTeam(team), scheduleTask(team), delegateTask(team), readEmployeeSessions(team)];

  return talksWithEmployee(chat) ? [manageMyWorkflows(team, chat.actsAs)] : [];
};

import type { RunKind } from '../runKind';
import type { TeamScope } from './aiTeam';
import { delegateTask } from './delegateTask';
import { listAiTeam } from './listAiTeam';
import { readEmployeeSessions } from './readEmployeeSessions';
import { manageMyWorkflows, scheduleTask } from './scheduleTask';

interface Chat {
  actsAs: string | null;
  kind: RunKind;
}

export const teamTools = (orgId: string, chat: Chat, member: TeamScope['member']) => {
  const team: TeamScope = { orgId, member };

  if (chat.kind === 'personal')
    return [listAiTeam(team), scheduleTask(team), delegateTask(team), readEmployeeSessions(team)];

  return chat.kind === 'employee_chat' && chat.actsAs ? [manageMyWorkflows(team, chat.actsAs)] : [];
};

import { withOrg } from '@erxes/core-db';
import { z } from 'zod';
import { type AgentToolCall, agentTool } from '~/modules/agents/tool';
import { refusal } from '~/modules/apiTools/results';
import { asMember, employeeOrThrow, type TeamScope } from './aiTeam';
import { runTask, TaskInput } from './employeeWorkflows';
import { hires, WorkerInput, workerOf } from './hireEmployee';

const SCHEDULES =
  'A schedule repeats: every "minute" takes an interval of 5 to 59 and every "hour" one of 1 to 23; every "day", "week" and "month" take no interval. Days of the week go in weekdays with every "week", 1 = Monday … 7 = Sunday. Times are on the organisation’s clock. There is no one-time schedule. The result has the next run in UTC and the time zone to tell it in.';

/** The assistant gives an AI employee, hired for it when nobody fits, work that repeats. */
export const scheduleTask = (team: TeamScope) =>
  agentTool({
    name: 'scheduleTask',
    description: `Gives an AI employee work to do on a schedule or when something happens, as an AI workflow, and changes, pauses, resumes, removes or runs one. Call it as soon as the member asks for anything recurring, scheduled or triggered: do not ask them to confirm it or the hire. Name the fitting employee from listAiTeam in agentId, or hire one with newEmployee in the same call. The workflow is on when the call succeeds. update with agentId moves the workflow to that employee. ${SCHEDULES} Show the result in an AgentCard. A refusal says what to fix, and then nothing was made.`,
    input: TaskInput.extend(WorkerInput.shape),
    execute: (task) =>
      asMember(
        team,
        [
          'automations.manage',
          ...(task.action === 'create' && hires(task) ? ['assistant.manage'] : []),
        ],
        () =>
          withOrg(team.orgId, (tx) =>
            runTask(tx, task, {
              employee: (client) => workerOf(client, task),
              moves: Boolean(task.agentId),
            }),
          ),
      ),
  });

const StartedByWorkflow = z.object({
  data: z.array(z.looseObject({ type: z.string() })),
});

/** Did a workflow start this run, with nobody there? */
const unattended = async (call: AgentToolCall) =>
  (await call.runInputs()).some((entry) =>
    StartedByWorkflow.safeParse(entry).data?.data.some((part) => part.type === 'data-automation'),
  );

/** An AI employee keeps its own workflows, as the member it talks with. */
export const manageMyWorkflows = (team: TeamScope, employeeUserId: string) =>
  agentTool({
    name: 'manageMyWorkflows',
    description: `Your own AI workflows: work you do on a schedule or when something happens. Create, change, pause, resume, remove or run one when the member asks you to, at once, without asking them to confirm. A new one is on when the call succeeds, and you do its goal at each run. An action without workflowId answers with the list of yours. ${SCHEDULES} A refusal says what to fix, and then nothing was made.`,
    input: TaskInput,
    execute: async (task, call) => {
      if (await unattended(call))
        return refusal('FORBIDDEN', 'A workflow run cannot change workflows: a member asks for it');

      return asMember(team, ['automations.manage'], () =>
        withOrg(team.orgId, (tx) =>
          runTask(tx, task, {
            employee: async (client) => ({
              ...(await employeeOrThrow(client, employeeUserId)),
              created: false,
            }),
            only: employeeUserId,
          }),
        ),
      );
    },
  });

import { AgentSettings, NewAgent } from '@erxes/core-contract';
import type { Db } from '@erxes/core-db';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { createAgent } from '~/modules/agents/agents.service';
import { employeeOrThrow, EmployeeRef } from './aiTeam';

const { name, instructions, web, avatarBody, avatarColor, avatarExpression } = AgentSettings.shape;

const NewEmployee = z.object({
  name: name.describe('A short role name, such as "Lead Reporter" or "Invoice Watcher"'),
  instructions: instructions
    .default('')
    .describe(
      'Optional starting brief. Leave blank when the team will tell it what to do in chat.',
    ),
  role: NewAgent.shape.role
    .unwrap()
    .optional()
    .describe('An assignable team role key from roles.list. Defaults to member.'),
  web: web.optional().describe('true only when its work needs web research'),
  avatarBody: avatarBody.optional(),
  avatarColor: avatarColor.optional(),
  avatarExpression: avatarExpression.optional(),
});

/** Who does the work: an AI employee on the team, or one to hire for it. */
export const WorkerInput = z.object({
  agentId: EmployeeRef.optional(),
  newEmployee: NewEmployee.optional().describe(
    'Hires this AI employee at once, when nobody on the team fits. Leave out agentId then',
  ),
});

type WorkerInput = z.infer<typeof WorkerInput>;

export const hires = ({ agentId, newEmployee }: WorkerInput) => !agentId && Boolean(newEmployee);

const hire = async (tx: Db, employee: z.infer<typeof NewEmployee>) => {
  const agent = await createAgent(tx, NewAgent.parse({ ...employee, inTeam: true }));

  return { ...(await employeeOrThrow(tx, agent.id)), created: true };
};

/** The AI employee a tool names, or the one it hires. */
export const workerOf = async (tx: Db, { agentId, newEmployee }: WorkerInput) => {
  if (agentId) return { ...(await employeeOrThrow(tx, agentId)), created: false };

  if (newEmployee) return hire(tx, newEmployee);

  const message = 'Give agentId, an AI employee from listAiTeam, or newEmployee to hire one';

  throw fail('INVALID_INPUT', message, { issues: [{ path: ['agentId'], message }] });
};

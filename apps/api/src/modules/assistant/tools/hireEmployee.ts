import { AgentSettings, NewAgent } from '@erxes/core-contract';
import { caller, type Db } from '@erxes/core-db';
import { z } from 'zod';
import { can } from '~/http/access';
import { fail } from '~/http/errors';
import { AREA_PERMISSIONS } from '~/http/keyRules';
import { createAgent } from '~/modules/agents/agents.service';
import { employeeOrThrow, EmployeeRef, faceOf } from './aiTeam';

const { name, instructions, web, avatarBody, avatarColor, avatarExpression } = AgentSettings.shape;
const { areas, pluginAccess, integrations, mcpServers } = NewAgent.shape.access.shape;

const NewEmployee = z.object({
  name: name.describe('A short role name, such as "Lead Reporter" or "Invoice Watcher"'),
  instructions: instructions.describe(
    'Who it is, what it does and how it reports, in a few sentences it follows in every task',
  ),
  access: z
    .object({
      areas: areas.optional().describe('Core areas, such as { "contacts": "read" }'),
      pluginAccess: pluginAccess
        .unwrap()
        .optional()
        .describe('Installed plugins by name, such as { "sales": "read" }'),
      integrations: integrations
        .unwrap()
        .optional()
        .describe('Connected app keys, such as ["github"]'),
      mcpServers: mcpServers.unwrap().optional().describe('Shared MCP server ids'),
    })
    .optional()
    .describe('Only what its work needs, "read" unless it changes data. Left out: reads contacts'),
  web: web.optional().describe('true only when its work needs web research'),
  avatarBody: avatarBody.optional(),
  avatarColor: avatarColor.optional(),
  avatarExpression: avatarExpression.optional(),
});

/** Who does the work: an AI employee on the team, or one to hire for it. */
export const WorkerInput = z.object({
  agentId: EmployeeRef.optional(),
  newEmployee: NewEmployee.optional().describe(
    'Hires this AI employee for the work, when nobody on the team fits. Leave out agentId then',
  ),
});

type WorkerInput = z.infer<typeof WorkerInput>;

export const hires = ({ agentId, newEmployee }: WorkerInput) => !agentId && Boolean(newEmployee);

/** The least access that helps: reading contacts, where the member may do so themselves. */
const safeAreas = () => {
  const member = caller('user');

  return AREA_PERMISSIONS.contacts.read.every((permission) => can(member, permission))
    ? { contacts: 'read' }
    : {};
};

const hire = async (tx: Db, employee: z.infer<typeof NewEmployee>) => {
  const { access } = employee;

  const agent = await createAgent(
    tx,
    NewAgent.parse({
      ...employee,
      inTeam: true,
      access: { ...access, areas: access?.areas ?? safeAreas() },
    }),
  );

  return { ...(await employeeOrThrow(tx, agent.id)), created: true };
};

const nobodyNamed = () => {
  const message = 'Give agentId, an AI employee from listAiTeam, or newEmployee to hire one';

  return fail('INVALID_INPUT', message, { issues: [{ path: ['agentId'], message }] });
};

export const workerPreview = async (tx: Db, { agentId, newEmployee }: WorkerInput) => {
  if (agentId)
    return { employee: faceOf(await employeeOrThrow(tx, agentId)), willHire: false as const };

  if (newEmployee) return { employee: { name: newEmployee.name }, willHire: true as const };

  throw nobodyNamed();
};

/** The AI employee a tool names, or the one it hires. */
export const workerOf = async (tx: Db, { agentId, newEmployee }: WorkerInput) => {
  if (agentId) return { ...(await employeeOrThrow(tx, agentId)), created: false };

  if (newEmployee) return hire(tx, newEmployee);

  throw nobodyNamed();
};

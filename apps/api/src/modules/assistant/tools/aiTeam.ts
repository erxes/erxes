import { agents, type Caller, type Db, enterScope, users } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import { and, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { can } from '~/http/access';
import { lackingMessage, notFound } from '~/http/errors';
import { StorageBusy } from '~/modules/agents/storage';
import { describeError, refusal } from '~/modules/apiTools/results';

export type Member = Extract<Caller, { type: 'user' }>;

/** The chat the AI team's tools run in, and the member whose chat it is, read again for each call. */
export interface TeamScope {
  orgId: string;
  member: () => Promise<Member | null>;
}

const Problems = z.object({ problems: z.array(z.string()) });

const refused = (error: unknown) => {
  if (error instanceof StorageBusy)
    return refusal('ASSISTANT_BUSY', 'That chat is answering already; try again shortly');

  return {
    ...describeError(error),
    ...(error instanceof ORPCError ? Problems.safeParse(error.data).data : undefined),
  };
};

/**
 * Runs a tool as the member whose chat it is, never as an AI employee or a key. What they may
 * not do, and what core refuses, comes back as a refusal the model can act on.
 */
export const asMember = async <T>(
  { orgId, member }: TeamScope,
  needs: readonly string[],
  work: (who: Member) => Promise<T>,
) => {
  const who = await member();

  if (!who || who.key)
    return refusal('FORBIDDEN', 'Only an active member can do this, in a chat of their own');

  const permission = needs.find((action) => !can(who, action));

  if (permission)
    return refusal('FORBIDDEN', lackingMessage(permission, 'member'), {
      permission,
      lacking: 'member',
    });

  return enterScope(who, orgId, () => work(who)).catch(refused);
};

export const EmployeeRef = z
  .string()
  .min(1)
  .max(64)
  .describe('The AI employee: its id or userId, from listAiTeam');

/** The active AI employees, each with its team member id. */
export const selectEmployees = (client: Db) =>
  client
    .select({
      id: agents.id,
      userId: users.id,
      name: agents.name,
      instructions: agents.instructions,
      avatarBody: agents.avatarBody,
      avatarColor: agents.avatarColor,
      avatarExpression: agents.avatarExpression,
      web: agents.web,
      memory: agents.memory,
    })
    .from(agents)
    .innerJoin(
      users,
      and(eq(users.id, agents.userId), eq(users.status, 'active'), eq(users.kind, 'agent')),
    );

export type Employee = Awaited<ReturnType<typeof selectEmployees>>[number];

/** An active AI employee by its agent id or its team member id. */
export const findEmployee = async (client: Db, id: string) => {
  const [row] = await selectEmployees(client)
    .where(or(eq(agents.id, id), eq(users.id, id)))
    .limit(1);

  return row;
};

export const employeeOrThrow = async (client: Db, id: string) => {
  const row = await findEmployee(client, id);

  if (!row) throw notFound('AI employee');

  return row;
};

/** An AI employee as a tool names it: what an AgentCard shows. */
export const faceOf = ({
  id,
  userId,
  name,
  avatarBody,
  avatarColor,
  avatarExpression,
}: Employee) => ({ id, userId, name, avatarBody, avatarColor, avatarExpression });

export const clipped = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

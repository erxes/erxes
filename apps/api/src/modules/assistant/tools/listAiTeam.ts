import { assistantThreads, assistantWorks, type Db, withOrg, agents } from '@erxes/core-db';
import { asc, and, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { can } from '~/http/access';
import { wholeList } from '~/lib/keyset';
import { localDateTime, orgTimezone } from '~/lib/orgTime';
import { employeeLink } from '~/modules/agents/links';
import { agentTool } from '~/modules/agents/tool';
import { listAutomations } from '~/modules/automations/automations.service';
import { asMember, clipped, selectEmployees, type TeamScope } from './aiTeam';
import { aiStepOf } from './employeeWorkflows';
import { sharedThread } from '../threads.service';

/** The newest chats and works of each employee it answers. */
const RECENT = 5;

const TEXT_MAX = 600;

/** The team's newest chats with each of these AI employees. */
const recentChats = async (tx: Db, employeeIds: string[]) => {
  const { id, title, actsAs, updatedAt } = assistantThreads;

  const ranked = tx
    .select({
      id,
      title,
      actsAs,
      updatedAt,
      rank: sql<number>`row_number() over (partition by ${actsAs} order by ${updatedAt} desc)`.as(
        'rank',
      ),
    })
    .from(assistantThreads)
    .where(and(sharedThread(), inArray(actsAs, employeeIds)))
    .as('ranked');

  return tx.select().from(ranked).where(lte(ranked.rank, RECENT)).orderBy(desc(ranked.updatedAt));
};

/** The newest record works the member gave each of these AI employees. */
const recentWorks = async (tx: Db, memberId: string, employeeIds: string[]) => {
  const { id, recordName, status, question, result, agentId, askedBy, updatedAt } = assistantWorks;

  const ranked = tx
    .select({
      id,
      recordName,
      status,
      question,
      result,
      agentId,
      updatedAt,
      rank: sql<number>`row_number() over (partition by ${agentId} order by ${updatedAt} desc)`.as(
        'rank',
      ),
    })
    .from(assistantWorks)
    .where(and(eq(askedBy, memberId), inArray(agentId, employeeIds)))
    .as('ranked');

  return tx.select().from(ranked).where(lte(ranked.rank, RECENT)).orderBy(desc(ranked.updatedAt));
};

const aiWorkflows = async (tx: Db) =>
  (await listAutomations(tx, {})).data.flatMap((workflow) => {
    const step = aiStepOf(workflow);

    return step ? [{ ...workflow, employee: step.agentId, goal: step.goal }] : [];
  });

const teamOf = async (tx: Db, memberId: string, seesWorkflows: boolean, timeZone: string) => {
  const employees = await wholeList((limit) =>
    selectEmployees(tx).orderBy(asc(agents.createdAt)).limit(limit),
  );

  const ids = employees.map((employee) => employee.userId);

  if (!ids.length) return [];

  const chats = await recentChats(tx, ids);
  const works = await recentWorks(tx, memberId, ids);
  const workflows = seesWorkflows ? await aiWorkflows(tx) : null;

  return employees.map((employee) => ({
    ...employee,
    instructions: clipped(employee.instructions, TEXT_MAX),
    link: employeeLink(employee.id),
    workflows:
      workflows
        ?.filter((workflow) => workflow.employee === employee.userId)
        .map(({ id, name, status, definition, goal, nextRunAt, stats, updatedAt }) => ({
          id,
          name,
          status,
          trigger: definition.trigger,
          goal: clipped(goal, TEXT_MAX),
          nextRunAt,
          nextRunLocal: nextRunAt ? localDateTime(timeZone, nextRunAt) : null,
          stats,
          updatedAt,
        })) ?? null,
    chats: chats
      .filter((chat) => chat.actsAs === employee.userId)
      .map(({ id, title, updatedAt }) => ({
        id,
        title,
        updatedAt,
        link: employeeLink(employee.id, { thread: id }),
      })),
    works: works
      .filter((work) => work.agentId === employee.userId)
      .map(({ id, recordName, status, question, result, updatedAt }) => ({
        id,
        recordName,
        status,
        question,
        result: result && clipped(result, TEXT_MAX),
        updatedAt,
      })),
  }));
};

/** The AI team the assistant runs for its member. */
export const listAiTeam = (team: TeamScope) =>
  agentTool({
    name: 'listAiTeam',
    description: `The organisation's active AI employees: what each is told to do, its AI workflows (null when the member may not see automations) with their next runs on the organisation's clock (nextRunLocal in timeZone), the team's ${RECENT} newest chats with it and the ${RECENT} newest record works the member gave it. Call it before you pick, schedule or hand work to an AI employee.`,
    input: z.object({}),
    replay: 'safe',
    outputLimits: { maxBytes: 256 * 1024 },
    execute: () =>
      asMember(team, [], (member) =>
        withOrg(team.orgId, async (tx) => {
          const timeZone = await orgTimezone(tx);

          return {
            ok: true as const,
            timeZone,
            employees: await teamOf(tx, member.userId, can(member, 'automations.view'), timeZone),
          };
        }),
      ),
  });

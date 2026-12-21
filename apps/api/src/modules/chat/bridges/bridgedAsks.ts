import { chatBridgePosts, type chatBridges, chatMessages, type Db, withOrg } from '@erxes/core-db';
import { and, eq } from 'drizzle-orm';
import { logger } from '~/logger';
import { peopleIn } from '../members.service';
import { bridgeKeys } from './bridges.service';
import { DRIVERS, refusalOf } from './senders';

const log = logger.child({ component: 'chat-bridge' });

const NAME_CHAR = /[\p{L}\p{N}_]/u;
const ADDRESS_CHAR = /[\p{L}\p{N}_.+-]/u;

interface Employee {
  userId: string;
  name: string | null;
}

const employeesNamed = (text: string, employees: Employee[]) => {
  const named = employees
    .flatMap((employee) => {
      const name = employee.name?.trim();

      return name ? [{ id: employee.userId, name, lower: name.toLocaleLowerCase() }] : [];
    })
    .toSorted((a, b) => b.name.length - a.name.length);

  const found = new Set<string>();

  for (const match of text.matchAll(/@/g)) {
    const start = match.index + 1;

    if (match.index > 0 && ADDRESS_CHAR.test(text.charAt(match.index - 1))) continue;

    const hit = named.find(
      (employee) =>
        text.slice(start, start + employee.name.length).toLocaleLowerCase() === employee.lower &&
        !NAME_CHAR.test(text.charAt(start + employee.name.length)),
    );

    if (hit) found.add(hit.id);
  }

  return [...found];
};

export const asked = async (
  tx: Db,
  channelId: string,
  { text, mentionsBot }: { text: string; mentionsBot: boolean },
) => {
  const employees = (await peopleIn(tx, channelId)).filter((person) => person.kind === 'agent');
  const named = employeesNamed(text, employees);

  if (named.length || !mentionsBot || !employees.length) return { mentions: named, choices: [] };

  if (employees.length === 1) return { mentions: employees.map((e) => e.userId), choices: [] };

  return {
    mentions: [],
    choices: employees.flatMap((employee) => (employee.name ? [employee.name] : [])),
  };
};

export const threadOf = async (
  tx: Db,
  bridge: { id: string; channelId: string },
  externalId: string | null,
) => {
  if (!externalId) return null;

  const [own] = await tx
    .select({ id: chatMessages.id, threadId: chatMessages.threadId })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.channelId, bridge.channelId),
        eq(chatMessages.bridgeId, bridge.id),
        eq(chatMessages.externalId, externalId),
      ),
    )
    .limit(1);

  const [root] = own
    ? [own]
    : await tx
        .select({ id: chatMessages.id, threadId: chatMessages.threadId })
        .from(chatBridgePosts)
        .innerJoin(chatMessages, eq(chatMessages.id, chatBridgePosts.messageId))
        .where(
          and(eq(chatBridgePosts.bridgeId, bridge.id), eq(chatBridgePosts.externalId, externalId)),
        )
        .limit(1);

  return root ? (root.threadId ?? root.id) : null;
};

export const sendChoices = async (
  orgId: string,
  bridge: typeof chatBridges.$inferSelect,
  threadExternalId: string,
  names: string[],
) => {
  const keys = await withOrg(orgId, async (tx) => (await bridgeKeys(tx, bridge)).keys);

  await DRIVERS[bridge.provider]
    .send(
      { keys, externalChannelId: bridge.externalChannelId },
      {
        text: `Mention an AI employee by name: ${names.map((name) => `@${name}`).join(', ')}`,
        name: 'erxes',
        avatarUrl: null,
        replyTo: null,
        threadExternalId,
        files: [],
        notedFiles: [],
        links: [],
      },
    )
    .catch((error: unknown) => {
      const refused = refusalOf(error);

      if (!refused) throw error;

      log.warn({ bridgeId: bridge.id, reason: refused }, 'chat bridge: could not list employees');
    });
};

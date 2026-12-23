import type { AgentSettings } from '@erxes/core-contract';
import { agents, type Db } from '@erxes/core-db';
import { count } from 'drizzle-orm';

type Avatar = Pick<AgentSettings, 'avatarBody' | 'avatarColor' | 'avatarExpression'>;

/** Every colour with room for a face, without the assistant's own `ink`. */
const COLORS: readonly Avatar['avatarColor'][] = [
  'blue',
  'teal',
  'amber',
  'violet',
  'green',
  'orange',
  'pink',
];

const BODIES: readonly Avatar['avatarBody'][] = [
  'squircle',
  'capsule',
  'pebble',
  'hexagon',
  'drop',
  'triangle',
  'cloud',
];

const EXPRESSIONS: readonly Avatar['avatarExpression'][] = [
  'attentive',
  'happy',
  'curious',
  'proud',
  'excited',
];

const at = <T>(list: readonly T[], index: number) => {
  const item = list[index % list.length];

  if (item === undefined) throw new Error('An avatar list is empty');

  return item;
};

/**
 * A look for a new agent: the colour fewest of its teammates have, and a shape that moves on
 * one each time the colours come round again, so no pair repeats before the fiftieth.
 */
export const pickAvatar = async (client: Db): Promise<Avatar> => {
  const rows = await client
    .select({ color: agents.avatarColor, total: count() })
    .from(agents)
    .groupBy(agents.avatarColor);

  const used = new Map(rows.map((row) => [row.color, row.total]));
  const uses = COLORS.map((color) => used.get(color) ?? 0);
  const fewest = Math.min(...uses);
  const index = uses.indexOf(fewest);
  const total = rows.reduce((sum, row) => sum + row.total, 0);

  return {
    avatarColor: at(COLORS, index),
    avatarBody: at(BODIES, index + fewest),
    avatarExpression: at(EXPRESSIONS, total),
  };
};

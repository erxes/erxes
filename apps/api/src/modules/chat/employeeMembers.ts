import { chatChannels, chatMembers, chatMessages, type Transaction, users } from '@erxes/core-db';
import { sql } from 'drizzle-orm';

export const addEmployeesWhereTheyPosted = async (tx: Transaction) => {
  await tx.execute(sql`SELECT set_config('app.system', 'on', true)`);
  await tx.execute(sql`
    INSERT INTO ${chatMembers} (org_id, channel_id, user_id)
    SELECT DISTINCT c.org_id, c.id, u.id
    FROM ${chatMessages} m
    JOIN ${chatChannels} c ON c.id = m.channel_id AND c.kind = 'channel'
    JOIN ${users} u ON u.id = m.user_id AND u.org_id = c.org_id
      AND u.kind = 'agent' AND u.status = 'active'
    ON CONFLICT DO NOTHING
  `);
  await tx.execute(sql`SELECT set_config('app.system', '', true)`);
};

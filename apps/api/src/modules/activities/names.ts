import { customers } from '@erxes/core-db';
import { sql } from 'drizzle-orm';

export const customerName = sql<
  string | null
>`coalesce(nullif(trim(concat_ws(' ', ${customers.firstName}, ${customers.lastName})), ''), ${customers.primaryEmail}, ${customers.primaryPhone})`;

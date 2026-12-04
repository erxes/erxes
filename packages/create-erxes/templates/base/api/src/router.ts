import type { RouterClient } from '@orpc/server';
import { helperProcedures } from '#/modules/helper/helper.ts';
import { itemProcedures } from '#/modules/items/items.ts';
import { teammateProcedures } from '#/modules/teammate/teammate.ts';

/** Every procedure, served at `/api/rpc/<group>/<name>`. */
export const router = {
  items: itemProcedures,
  helper: helperProcedures,
  teammates: teammateProcedures,
};

/** The typed client the UI builds (`ui/src/orpc.ts`). */
export type Client = RouterClient<typeof router>;

import { db, requestOrgId } from '@erxes/core-db';
import { fail } from '~/http/errors';
import { scoped, unscoped } from '~/orpc';
import { checkKind, syncKind } from './check';
import { MsdRefused } from './client';
import { listOrders, listSyncLogs, resendOrder } from './orders';

/** Microsoft Dynamics' own refusal as GATEWAY_REFUSED; anything else as it is. */
const refusedAsGateway = async <T>(work: () => Promise<T>) => {
  try {
    return await work();
  } catch (error) {
    if (error instanceof MsdRefused) {
      throw fail('GATEWAY_REFUSED', `Microsoft Dynamics refused: ${error.message}`);
    }

    throw error;
  }
};

export const msdynamicsRouter = {
  // Unscoped: they call Microsoft Dynamics between their own short scopes.
  check: unscoped.msdynamics.check.handler(({ input }) =>
    refusedAsGateway(() => checkKind(requestOrgId(), input.kind)),
  ),
  sync: unscoped.msdynamics.sync.handler(({ input }) =>
    refusedAsGateway(() => syncKind(requestOrgId(), input.kind, input.action, input.codes)),
  ),
  orders: scoped.msdynamics.orders.handler(({ input }) => listOrders(db(), input)),
  resendOrder: scoped.msdynamics.resendOrder.handler(({ input }) =>
    resendOrder(db(), input.invoiceId, input.confirmed),
  ),
  history: scoped.msdynamics.history.handler(({ input }) => listSyncLogs(db(), input)),
};

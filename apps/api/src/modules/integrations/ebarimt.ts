import { CursorQuery } from '@erxes/core-contract';
import { anyActive, configOf } from '~/modules/ebarimt/plan';
import { RECEIPT_ACTIONS } from '~/modules/ebarimt/receiptActions';
import { listReceipts } from '~/modules/ebarimt/receipts.service';
import { countUnresolved } from '~/modules/ebarimt/unconfirmed';
import type { PagedIntegration } from './define';

export const ebarimt: PagedIntegration = {
  key: 'ebarimt',
  name: 'eBarimt',
  summary: 'Mongolian tax receipts for paid invoices, sent through your PosAPI.',
  category: 'government',
  countries: ['MN'],
  permission: 'integrations.manage',
  actions: RECEIPT_ACTIONS,
  async status(tx) {
    if (!(await configOf(tx))) return { state: 'not-set-up', count: null };

    if (!(await anyActive(tx))) return { state: 'off', count: null };

    // A failed receipt a plugin recorded is the plugin's to send again, not core's.
    const failed = await listReceipts(tx, {
      ...CursorQuery.parse({ limit: 1 }),
      status: 'failed',
      recorded: false,
    });

    // Each unconfirmed one waits for staff to check the eBarimt portal.
    const count = (failed.totalCount ?? 0) + (await countUnresolved(tx));

    return count ? { state: 'attention', count } : { state: 'connected', count: null };
  },
};

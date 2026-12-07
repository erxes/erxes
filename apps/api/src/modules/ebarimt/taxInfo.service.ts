import type { coreContract } from '@erxes/core-contract';
import type { Db } from '@erxes/core-db';
import type { InferContractRouterInputs } from '@orpc/contract';
import { fail, notFound } from '~/http/errors';
import { configOf, productInfo, rulesOf } from './plan';
import { baseTaxOf, lineTaxOf } from './productRules';

type Input = InferContractRouterInputs<typeof coreContract>['ebarimt']['taxInfo'];

/**
 * A sale's tax by eBarimt config `ebarimtId` (else the default) and each line's exception to it,
 * by the same rules core's receipts follow. 404 for an unknown config, 409 when there is none.
 */
export const taxInfo = async (client: Db, { ebarimtId, lines }: Input) => {
  const settings = await configOf(client, ebarimtId);

  if (!settings) {
    if (ebarimtId) throw notFound('eBarimt config');

    throw fail('EBARIMT_NOT_SET_UP', 'eBarimt is not set up');
  }

  const ids = [...new Set(lines.flatMap((line) => line.productId ?? []))];
  const products = await productInfo(client, ids);
  const rules = await rulesOf(client, settings.id);

  return {
    taxInfo: baseTaxOf(settings),
    lines: lines.map((line) =>
      lineTaxOf(
        settings,
        rules,
        { productId: line.productId ?? null, tax: line.tax },
        (line.productId && products.get(line.productId)?.categoryPath) || [],
      ),
    ),
  };
};

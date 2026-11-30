import { caller } from '@erxes/core-db';
import { callerCan } from '~/http/access';
import { fail } from '~/http/errors';
import type { Integration } from './define';
import { keyedOf } from './registry';

const keyOpens = ({ key, permission }: Pick<Integration, 'key' | 'permission'>) => {
  const who = caller();

  if (who.type !== 'user' || !who.key?.integrations.includes(key)) return false;

  return who.onBehalfOf ? who.onBehalfOf.memberAllows.includes(permission) : true;
};

export const manages = (integration: Pick<Integration, 'permission'>) =>
  callerCan(integration.permission);

export const uses = (integration: Pick<Integration, 'key' | 'permission'>) =>
  manages(integration) || keyOpens(integration);

export const connectable = (key: string) => {
  const integration = keyedOf(key);

  if (!manages(integration)) {
    throw fail('NOT_ALLOWED', "Your role doesn't allow this", {
      permission: integration.permission,
    });
  }

  return integration;
};

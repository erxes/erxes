import { caller } from '@erxes/core-db';
import { callerCan } from '~/http/access';
import { fail } from '~/http/errors';
import type { Integration } from './define';
import { ensureOffered, keyedOf } from './registry';

const keyOpens = ({ key, permission }: Pick<Integration, 'key' | 'permission'>) => {
  const who = caller();

  if (who.type !== 'user' || !who.key?.integrations.includes(key)) return false;

  return who.onBehalfOf ? who.onBehalfOf.memberAllows.includes(permission) : true;
};

export const manages = (integration: Pick<Integration, 'permission'>) =>
  callerCan(integration.permission);

export const uses = (integration: Pick<Integration, 'key' | 'permission'>) =>
  manages(integration) || keyOpens(integration);

export const mayUse = (integration: Pick<Integration, 'key' | 'permission'>) =>
  caller().type !== 'user' || uses(integration);

export const ensureManageable = (integration: Pick<Integration, 'permission'>) => {
  if (!manages(integration)) {
    throw fail('NOT_ALLOWED', "Your role doesn't allow this", {
      permission: integration.permission,
    });
  }
};

export const connectable = (key: string) => {
  const integration = keyedOf(key);

  ensureManageable(integration);

  return integration;
};

/** The integration, when the caller manages it or their key opens it. */
export const listable = (key: string) => {
  const integration = keyedOf(key);

  ensureOffered(integration);

  if (!uses(integration)) {
    throw fail('NOT_ALLOWED', "Your role doesn't allow this", {
      permission: integration.permission,
    });
  }

  return integration;
};

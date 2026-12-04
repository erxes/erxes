import { defineIntegration } from '@erxes/plugin-sdk/integrations';
import { msdClient, msdKeys, verifyMsd } from '~/modules/msdynamics/client';

/**
 * Microsoft Dynamics (Business Central): each paid invoice becomes a sales order
 * there, its lines by the products' codes (`modules/msdynamics`).
 */
export const msdynamics = defineIntegration({
  key: 'msdynamics',
  name: 'Microsoft Dynamics',
  summary: 'Sends each paid invoice to your Microsoft Dynamics as a sales order.',
  category: 'accounting',
  countries: [],
  permission: 'integrations.manage',
  keys: msdKeys,
  client: (keys) => msdClient(keys),
  verify: verifyMsd,
});

import { modelProvider } from '../modelProvider';

export const trustedrouter = modelProvider({
  key: 'trustedrouter',
  name: 'TrustedRouter',
  summary: 'Models from many labs through one key, for the assistant and AI employees.',
  dashboard: 'https://trustedrouter.com/console/api-keys?utm_source=erxes',
  baseUrl: 'https://api.trustedrouter.com/v1',
  modelsPath: '/models?output_modalities=text',
  checkPath: '/key',
  headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}`, 'X-Title': 'erxes' }),
});

import { modelProvider } from '../modelProvider';

export const grok = modelProvider({
  key: 'grok',
  name: 'Grok',
  summary: 'xAI Grok models for the assistant and AI employees.',
  dashboard: 'https://console.x.ai',
  baseUrl: 'https://api.x.ai/v1',
});

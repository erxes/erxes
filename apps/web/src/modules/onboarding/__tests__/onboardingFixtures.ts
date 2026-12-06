const SETUP_STARTED = '2026-12-07T00:00:00.000Z';

export type Made = { id: string; key: string; createdAt: string; updatedAt: string };

export const made = (id: string, key = id): Made => ({
  id,
  key,
  createdAt: '2026-12-07T00:01:00.000Z',
  updatedAt: '2026-12-07T00:01:00.000Z',
});

export const earlier = (id: string, key = id): Made => ({
  id,
  key,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});

export const OPENAI = {
  key: 'openai',
  plugin: null,
  connection: null,
  name: 'OpenAI',
  summary: '',
  category: 'ai',
  countries: [],
  permission: 'assistant.manage',
  scopes: ['org', 'personal'],
  dashboard: null,
  keyed: true,
  fields: [{ key: 'apiKey', label: 'API key', type: 'secret', optional: false }],
  payments: null,
  sms: false,
  oauth: null,
  status: { state: 'not-set-up', count: 0 },
  actions: [],
};

export const threadRow = (id: string) => ({
  id,
  title: null,
  actsAs: null,
  plugin: null,
  agentKey: null,
  instance: null,
  pinned: false,
  createdAt: SETUP_STARTED,
  updatedAt: SETUP_STARTED,
});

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

export const CORE_GOALS = [
  'Import customers: From Excel or CSV',
  'Track leads: From first contact to sale',
  'Add products: Names, prices, categories',
  'Message customers: Email or SMS to many',
  'Automate routine work: Follow-ups that send themselves',
  'Look around first: Set up later',
];

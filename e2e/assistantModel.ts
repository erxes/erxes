import { z } from 'zod';
import {
  type ChatRequest,
  firstWords,
  type Reply,
  type Titles,
} from '../apps/api/src/__tests__/fakeModel';
import { CONTACTS_TOUR } from './assistantTourSteps';

export const MODEL_KEY = 'e2e-fake-model-key';

export const MODEL_PORT = Number(process.env.E2E_MODEL_PORT ?? 3510);

const ToolCalls = z.object({
  tool_calls: z.array(
    z.object({ function: z.object({ name: z.string(), arguments: z.string() }) }),
  ),
});

const References = z.object({
  references: z.array(z.object({ ref: z.string(), label: z.string() })).default([]),
});

const REF = /\[\[ref:[\w-]+\]\]/g;

const textsOf = (content: ChatRequest['messages'][number]['content']) =>
  typeof content === 'string' ? [content] : (content ?? []).map((part) => part.text ?? '');

const referencesIn = (text: string) => {
  try {
    return References.safeParse(JSON.parse(text)).data?.references ?? [];
  } catch {
    return [];
  }
};

const turnOf = (request: ChatRequest) => {
  const start = request.messages.findLastIndex((message) => message.role === 'user');
  const [asked = '', ...context] = textsOf(request.messages[start]?.content ?? null);
  const after = request.messages.slice(start + 1);

  const calls = after
    .flatMap((message) => ToolCalls.safeParse(message).data?.tool_calls ?? [])
    .map((call) => call.function.name);

  const records = after
    .filter((message) => message.role === 'tool')
    .flatMap((message) => textsOf(message.content).flatMap(referencesIn));

  const seen = context.join('\n');

  return { asked, calls, records, seen, refs: seen.match(REF) ?? [] };
};

type Turn = ReturnType<typeof turnOf>;

const addCustomer = (name: string, { calls }: Turn): Reply =>
  calls.length === 0
    ? {
        reasoning: 'The member wants a new customer, so I will create it.',
        tool: 'callApi',
        input: { procedure: 'customers.create', input: { firstName: name } },
      }
    : { text: `Added ${name} as a customer.` };

const DEALS = [
  { won: 4, value: '$18,400' },
  { won: 3, value: '$12,950' },
  { won: 2, value: '$9,700' },
];

const topCustomersTable = (records: Turn['records']) => {
  const rows = records
    .slice(0, DEALS.length)
    .map(
      (record, index) =>
        `| ${index + 1} | ${record.ref} | ${DEALS[index]?.won} | ${DEALS[index]?.value} |`,
    );

  return [
    `Here are the **top ${rows.length} customers** by won deal value this quarter:`,
    '',
    '| # | Customer | Won deals | Value |',
    '| - | --- | --: | --: |',
    ...rows,
    '',
    `${records[0]?.ref ?? 'The first customer'} leads with \`4\` won deals.`,
  ].join('\n');
};

const topCustomers = ({ calls, records }: Turn): Reply => {
  if (calls.length === 0) {
    return {
      reasoning:
        'The member wants the top customers by won deal value. I will find the customer list procedure first.',
      tool: 'searchApi',
      input: { query: 'customers' },
    };
  }

  if (calls.length === 1) {
    return { tool: 'callApi', input: { procedure: 'customers.list', input: { limit: 3 } } };
  }

  if (calls.length === 2) {
    return { tool: 'callApi', input: { procedure: 'deals.summary', input: {} } };
  }

  return { text: topCustomersTable(records) };
};

const WELCOME_FORM = [
  'Two details before I draft it.',
  '',
  '<a2ui>',
  'surface("welcome")',
  '$/form/channel = ["email"]',
  '$/form/mention = ""',
  'root = Ask("Where should it go, and what must it say?", fields, send)',
  'fields = Column([channel, mention])',
  'channel = ChoicePicker("Channel", "mutuallyExclusive", [{label: "Email", value: "email", icon: "mail", hint: "Newsletter list"}, {label: "SMS", value: "sms", icon: "phone", hint: "Customers with a phone"}, {label: "Messenger", value: "messenger", icon: "message", hint: "Recent chats"}], $/form/channel, "cards")',
  'mention = TextField("Anything the message must mention?", $/form/mention, "A discount code, a link…")',
  'send = Button(Text("Draft message"), "primary", Event("draft_welcome", {channel: $/form/channel, mention: $/form/mention}))',
  '</a2ui>',
].join('\n');

const Pressed = z.object({ context: z.object({ channel: z.array(z.string()) }) });

const welcomeDraft = ({ seen }: Turn): Reply => {
  const sent = Pressed.safeParse(JSON.parse(seen.slice(seen.indexOf('{"event"')))).data;

  return { text: `Thanks. I will draft the welcome message for ${sent?.context.channel[0]}.` };
};

const SALES = [
  'Sales this quarter, all channels, in MNT.',
  '',
  '<a2ui>',
  'surface("sales-quarter")',
  'root = Column([stats, chart, table, next])',
  'stats = Row([Stat("Revenue", "₮118.9M", "+8%", "good"), Stat("Orders", "412", "+5%", "good"), Stat("Average order", "₮288.6K", "-2%", "bad")])',
  'chart = Chart("bar", ["Jul", "Aug", "Sep"], [{name: "Revenue", values: [31200000, 40100000, 47600000]}], "Revenue by month", "₮")',
  'table = Table([{label: "City"}, {label: "Status"}, {label: "Revenue", align: "end"}], [["Ulaanbaatar", "Growing", "₮84.4M"], ["Darkhan", "Flat", "₮21.3M"], ["Erdenet", "Growing", "₮13.2M"]])',
  'next = Row([Button(Text("Break down by channel"), "primary", Event("sales_by_channel")), Button(Text("Compare with last quarter"), "default", Event("compare_quarter"))])',
  '</a2ui>',
].join('\n');

const aboutRecords = (refs: string[]): Reply => ({
  text: [
    `Here is what I know about ${refs.join(' and ')}:`,
    '',
    '- Added to the workspace this month',
    '- No open deals yet',
    '- Last contacted by email',
  ].join('\n'),
});

const SALES_REPORT = [
  '<a2ui>',
  'surface("sales-september")',
  'root = Column([scope, stats, trendTitle, trend, orders, splitTitle, split, cities, takeawaysTitle, takeaways])',
  'scope = Text("September 2026 · all channels · MNT · 412 orders", "caption")',
  'orders = Chart("bar", ["Week 1", "Week 2", "Week 3", "Week 4"], [{name: "Orders", values: [88, 97, 106, 121]}], "Orders by week", "orders")',
  'stats = Row([Stat("Revenue", "₮118.9M", "+8% vs Aug", "good"), Stat("Orders", "412", "+5% vs Aug", "good"), Stat("Average order", "₮288.6K", "−2% vs Aug", "bad")])',
  'trendTitle = Text("## Revenue over time")',
  'trend = Chart("line", ["Week 1", "Week 2", "Week 3", "Week 4"], [{name: "Revenue", values: [24100000, 27800000, 31200000, 35800000]}], "Weekly revenue", "₮")',
  'splitTitle = Text("## Where it came from")',
  'split = Row([Chart("hbar", ["Ulaanbaatar", "Darkhan", "Erdenet"], [{name: "Revenue", values: [84400000, 21100000, 13400000]}], "Revenue by city", "₮"), Chart("pie", ["Web", "Stores"], [{name: "Revenue", values: [71200000, 47700000]}], "Revenue by channel", "₮")])',
  'cities = Table([{label: "City"}, {label: "Orders", align: "end"}, {label: "Revenue", align: "end"}, {label: "vs Aug", align: "end", signed: true}], [["Ulaanbaatar", "292", "₮84.4M", "+6%"], ["Darkhan", "73", "₮21.1M", "+14%"], ["Erdenet", "47", "₮13.4M", "−3%"], ["Total", "412", "₮118.9M", "+8%"]], "Orders by city", 4)',
  'takeawaysTitle = Text("## Key takeaways")',
  'takeaways = Text("- Ulaanbaatar brings 71% of revenue.\\n- Darkhan grew fastest at +14%.")',
  '</a2ui>',
].join('\n');

const CITY_TABLE = [
  'City,Orders,Revenue (MNT)',
  'Ulaanbaatar,292,84400000',
  'Darkhan,73,21100000',
  'Erdenet,47,13400000',
].join('\n');

const MEETING_NOTES = [
  '# Weekly sales meeting',
  '',
  '**Date:** 12 November 2026 · **Attendees:** Nomin, Bat-Erdene, Saraa',
  '',
  '## Decisions',
  '',
  '1. Launch the winter bundle in Darkhan on 1 December.',
  '2. Move the Erdenet follow-ups to the new pipeline.',
  '',
  '## Next steps',
  '',
  '| Owner | Task | Due |',
  '| --- | --- | --- |',
  '| Nomin | Price the winter bundle | 20 Nov |',
  '| Saraa | Call the five largest Erdenet accounts | 22 Nov |',
].join('\n');

const deliver = (
  { calls }: Turn,
  artifact: { format: string; title: string; content: string },
): Reply =>
  calls.length === 0
    ? { tool: 'createArtifact', input: artifact }
    : { text: `${artifact.title} is ready.` };

const ATTACHED = /\[Attachment\] "([^"]+)"/;

const BETWEEN_MARKERS = /<<<\n([\s\S]*?)\n>>>/;

const readAttached = ({ seen }: Turn): Reply => {
  const name = ATTACHED.exec(seen)?.[1];
  const firstLine = BETWEEN_MARKERS.exec(seen)?.[1]?.split('\n')[0];

  return {
    text: name
      ? `I read **${name}**. Its first line is: ${firstLine ?? 'an image'}.`
      : 'I do not see an attachment.',
  };
};

const Selected = z.object({ title: z.string(), path: z.string(), visibleText: z.string() });

const SELECTION = /\[Page selection\][^{]*(\{.*\})/;

const selectedOf = (seen: string) => {
  try {
    return Selected.safeParse(JSON.parse(SELECTION.exec(seen)?.[1] ?? '')).data;
  } catch {
    return undefined;
  }
};

const explainSelection = ({ seen }: Turn): Reply => {
  const selected = selectedOf(seen);

  if (!selected) return { text: 'I do not see a selection.' };

  const lines = selected.visibleText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3);

  return {
    text: [
      `You selected **${selected.title}** on \`${selected.path}\`. It starts with:`,
      '',
      ...lines.map((line) => `- ${line}`),
    ].join('\n'),
  };
};

const automationPlan = ({ calls }: Turn): Reply => {
  if (calls.length === 0) return { tool: 'loadSkill', input: { name: 'author-automation' } };

  if (calls.length === 1) return { tool: 'searchApi', input: { query: 'automation triggers' } };

  return {
    text: [
      'Here is the draft I will save. It stays off until you turn it on in Automations:',
      '',
      '- **Name:** Tag website leads',
      '- **When:** a lead is created with source *Website*',
      '- **Then:** add the tag `website` and assign the lead to the sales team',
      '',
      'Shall I create the draft?',
    ].join('\n'),
  };
};

const showContacts = ({ calls }: Turn): Reply =>
  calls.includes('showOnPage')
    ? { text: 'Follow the highlights.' }
    : { tool: 'showOnPage', input: CONTACTS_TOUR };

const NAMED = /^Add a customer named (.+)$/;

export const script = (request: ChatRequest): Reply => {
  const turn = turnOf(request);
  const name = NAMED.exec(turn.asked)?.[1];

  if (name) return addCustomer(name, turn);

  if (turn.asked.startsWith('Who are our top')) return topCustomers(turn);

  if (turn.seen.includes('"event":"draft_welcome"')) return welcomeDraft(turn);

  if (turn.asked.startsWith('Set up E2E Org with me'))
    return turn.calls.includes('loadSkill')
      ? { text: 'Let’s set up E2E Org, one step at a time.' }
      : { tool: 'loadSkill', input: { name: 'workspace-setup' } };

  if (turn.seen.includes('"event":"sales_by_channel"'))
    return { text: 'Web brought ₮71.2M, stores ₮47.7M.' };

  if (turn.asked.startsWith('Draft a welcome')) return { text: WELCOME_FORM };

  if (turn.asked.startsWith('Show sales this quarter')) return { text: SALES };

  if (turn.asked.startsWith('Show a gauge') || turn.asked.startsWith('[UI check]'))
    return {
      text: 'Orders so far.\n\n<a2ui>\nsurface("gauge")\nroot = Gauge("Orders", 312)\n</a2ui>',
    };

  if (turn.asked.startsWith('Show me around contacts')) return showContacts(turn);

  if (turn.asked.startsWith('Set up an automation')) return automationPlan(turn);

  if (turn.asked.startsWith('Make a sales report'))
    return deliver(turn, {
      format: 'report',
      title: 'September sales report',
      content: SALES_REPORT,
    });

  if (turn.asked.startsWith('Export orders by city'))
    return deliver(turn, { format: 'csv', title: 'Orders by city', content: CITY_TABLE });

  if (turn.asked.startsWith('Write the meeting notes'))
    return deliver(turn, {
      format: 'markdown',
      title: 'Weekly sales meeting',
      content: MEETING_NOTES,
    });

  if (turn.asked.startsWith('What is in the file')) return readAttached(turn);

  if (turn.asked.startsWith('Explain what I selected')) return explainSelection(turn);

  if (turn.refs.length && (turn.asked.includes('@') || turn.asked.includes('this')))
    return aboutRecords([...new Set(turn.refs)]);

  return { text: 'Hello! How can I help?' };
};

export const titles: Titles = (prompt) => {
  const name = NAMED.exec(prompt)?.[1];

  if (name) return `New customer ${name}`;

  if (prompt.startsWith('Who are our top')) return 'Top customers this quarter';

  if (prompt.startsWith('Draft a welcome')) return 'Welcome message for new customers';

  if (prompt.startsWith('Show sales this quarter')) return 'Sales this quarter';

  if (prompt.startsWith('Set up an automation')) return 'Tag website leads';

  if (prompt.startsWith('Hello there')) return 'Greeting';

  if (prompt.startsWith('Make a sales report')) return 'September sales report';

  if (prompt.startsWith('Export orders by city')) return 'Orders by city';

  if (prompt.startsWith('What is in the file')) return 'Reading an attached file';

  if (prompt.startsWith('Write the meeting notes')) return 'Weekly sales meeting notes';

  if (prompt.startsWith('Explain what I selected')) return 'About the selected table';

  return firstWords(prompt.replaceAll('@', ''));
};

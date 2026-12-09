const block = (lines: string[]) => ['<a2ui>', ...lines, '</a2ui>'].join('\n');

export const member = (id: number, words: string) => ({
  id,
  kind: 'assistant.user',
  data: [{ type: 'text', text: words }],
});

export const said = (id: number, words: string) => ({
  id,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content: [{ type: 'text', text: words }], stopReason: 'stop' }],
});

export const KIND = block([
  'surface("setup-kind")',
  '$/form/kind = []',
  'root = Ask("What kind of business is Acme?", kind, next)',
  'kind = ChoicePicker(_, "mutuallyExclusive", [{label: "Store", value: "store", icon: "store"}, {label: "Services", value: "services", icon: "briefcase"}], $/form/kind, "cards", other=true)',
  'next = Button(Text("Continue"), "primary", Event("onboarding_step", {kind: $/form/kind}))',
]);

export const FOCUS = [
  'Nice. One more question.',
  '',
  block([
    'surface("setup-focus")',
    '$/form/focus = ["contacts"]',
    'root = Ask("What should we set up first?", focus, next)',
    'focus = ChoicePicker(_, "multipleSelection", [{label: "Contacts & leads", value: "contacts", icon: "users"}, {label: "Products", value: "products", icon: "package"}], $/form/focus, "cards")',
    'next = Button(Text("Make my plan"), "primary", Event("onboarding_step", {focus: $/form/focus}))',
  ]),
].join('\n');

export const PLAIN_FORM = block([
  'surface("setup-form")',
  '$/form/what = ""',
  '$/form/first = []',
  'root = Card(fields)',
  'fields = Column([what, first, next])',
  'what = TextField("What does Acme do?", $/form/what, "e.g. retail store, clinic")',
  'first = ChoicePicker("What would you like to set up first?", "multipleSelection", [{label: "Sales pipelines", value: "sales"}, {label: "Point of sale", value: "pos"}], $/form/first, "chips")',
  'next = Button(Text("Next"), "primary", Event("onboarding_step", {what: $/form/what, first: $/form/first}))',
]);

export const plan = (channels: string, customers: string) =>
  block([
    `surface("plan-${channels}-${customers}")`,
    `root = Plan([{title: "Basics", status: "done", note: "Store"}, {title: "Inbox channels", status: "${channels}"}, {title: "Import customers", status: "${customers}"}])`,
  ]);

export const IMPORT = [
  plan('done', 'current'),
  block([
    'surface("setup-import")',
    'root = Ask("Drop your customer list", drop, next, 2, 2, skip)',
    'drop = FileDrop("Your customer list")',
    'next = Button(Text("Import"), "primary", Event("onboarding_step", {customers: "file"}))',
    'skip = Button(Text("Skip"), "borderless", Event("onboarding_step", {customers: "later"}))',
  ]),
].join('\n\n');

export const SUMMARY = [
  'All set.',
  '',
  plan('done', 'done'),
  '',
  block([
    'surface("setup-summary")',
    'root = Table([{label: "Set up"}, {label: "Result"}], [["Inbox channels", "Email"], ["Customers", "12 imported"]])',
  ]),
].join('\n');

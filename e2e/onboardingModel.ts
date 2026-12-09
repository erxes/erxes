import type { Reply } from '../apps/api/src/__tests__/fakeModel';
import { type MemberTurn, memberOnboardingReply } from './memberOnboardingModel';

const block = (lines: string[]) => ['<a2ui>', ...lines, '</a2ui>'].join('\n');

const SETUP_KIND = block([
  'surface("setup-kind")',
  '$/form/kind = []',
  'root = Ask("What kind of business is E2E Org?", kind, next)',
  'kind = ChoicePicker(_, "mutuallyExclusive", [{label: "Store", value: "store", icon: "store", hint: "Shop with walk-ins"}, {label: "Services", value: "services", icon: "briefcase", hint: "Agency, studio, clinic"}, {label: "Café or restaurant", value: "food", icon: "heart", hint: "Food and drinks"}, {label: "Online shop", value: "online", icon: "cart", hint: "Sells on the web"}], $/form/kind, "cards", other=true)',
  'next = Button(Text("Continue"), "primary", Event("onboarding_step", {kind: $/form/kind}))',
]);

const SETUP_FOCUS = block([
  'surface("setup-focus")',
  '$/form/focus = ["contacts"]',
  'root = Ask("What should we set up first?", focus, next)',
  'focus = ChoicePicker(_, "multipleSelection", [{label: "Contacts & leads", value: "contacts", icon: "users", hint: "Tags, lead forms"}, {label: "Products", value: "products", icon: "package", hint: "Catalog, prices"}, {label: "Broadcasts", value: "broadcasts", icon: "megaphone", hint: "Email and SMS"}, {label: "Automations", value: "automations", icon: "bolt", hint: "Follow-ups"}], $/form/focus, "cards", other=true)',
  'next = Button(Text("Make my plan"), "primary", Event("onboarding_step", {focus: $/form/focus}))',
]);

const plan = (id: string, channels: string, customers: string) =>
  block([
    `surface("${id}")`,
    `root = Plan([{title: "Basics", status: "done", note: "Store · Contacts"}, {title: "Inbox channels", status: "${channels}"}, {title: "Import customers", status: "${customers}"}])`,
  ]);

const SETUP_CHANNELS = [
  plan('plan-1', 'current', 'todo'),
  block([
    'surface("setup-channels")',
    '$/form/channels = ["email"]',
    'root = Ask("Where do customers message you?", channels, next, 1, 2, skip)',
    'channels = ChoicePicker(_, "multipleSelection", [{label: "Email", value: "email", icon: "mail", hint: "Shared inbox"}, {label: "Messenger", value: "messenger", icon: "message", hint: "Facebook page"}, {label: "Website chat", value: "chat", icon: "world", hint: "Widget on your site"}, {label: "Phone", value: "phone", icon: "phone", hint: "Calls and SMS"}], $/form/channels, "cards", other=true)',
    'next = Button(Text("Continue"), "primary", Event("onboarding_step", {channels: $/form/channels}))',
    'skip = Button(Text("Skip"), "borderless", Event("onboarding_step", {channels: []}))',
  ]),
].join('\n\n');

const SETUP_IMPORT = [
  plan('plan-2', 'done', 'current'),
  block([
    'surface("setup-import")',
    'root = Ask("Drop your customer list", drop, next, 2, 2, skip)',
    'drop = FileDrop("CSV or Excel with your customers")',
    'next = Button(Text("Import"), "primary", Event("onboarding_step", {customers: "file"}))',
    'skip = Button(Text("Skip"), "borderless", Event("onboarding_step", {customers: "later"}))',
  ]),
].join('\n\n');

const SETUP_DONE = [
  plan('plan-3', 'done', 'done'),
  block([
    'surface("setup-summary")',
    'root = Table([{label: "Set up"}, {label: "Result"}], [["Inbox channels", "Email"], ["Customers", "1 imported"]])',
  ]),
].join('\n\n');

const setupStep = (seen: string): Reply => {
  if (seen.includes('"customers"')) return { text: SETUP_DONE };

  if (seen.includes('"channels"')) return { text: SETUP_IMPORT };

  if (seen.includes('"focus"')) return { text: SETUP_CHANNELS };

  return { text: SETUP_FOCUS };
};

export const onboardingReply = (turn: MemberTurn): Reply | null => {
  const member = memberOnboardingReply(turn);

  if (member) return member;

  if (turn.seen.includes('"event":"onboarding_step"')) return setupStep(turn.seen);

  return turn.asked.startsWith('Start setting up') ? { text: SETUP_KIND } : null;
};

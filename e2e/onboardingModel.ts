import type { Reply } from '../apps/api/src/__tests__/fakeModel';

const SETUP_FOCUS = [
  'Let’s set up your workspace.',
  '',
  '<a2ui>',
  'surface("setup-focus")',
  '$/form/focus = ["contacts"]',
  'root = Ask("What should we set up first?", focus, next, 1, 2)',
  'focus = ChoicePicker(_, "multipleSelection", [{label: "Contacts & leads", value: "contacts", icon: "users", hint: "Tags, lead forms"}, {label: "Products", value: "products", icon: "package", hint: "Catalog, prices"}, {label: "Broadcasts", value: "broadcasts", icon: "megaphone", hint: "Email and SMS"}, {label: "Automations", value: "automations", icon: "bolt", hint: "Follow-ups"}], $/form/focus, "cards")',
  'next = Button(Text("Next"), "primary", Event("onboarding_step", {focus: $/form/focus}))',
  '</a2ui>',
].join('\n');

const SETUP_TEAM = [
  '<a2ui>',
  'surface("setup-team")',
  '$/form/team = ["small"]',
  'root = Ask("How big is your team?", team, next, 2, 2, skip)',
  'team = ChoicePicker(_, "mutuallyExclusive", [{label: "Just me", value: "solo", icon: "user-plus", hint: "One seat"}, {label: "2–10 people", value: "small", icon: "users", hint: "A small team"}, {label: "11–50 people", value: "medium", icon: "building", hint: "Several teams"}, {label: "More than 50", value: "large", icon: "world", hint: "Many branches"}], $/form/team, "cards")',
  'next = Button(Text("Next"), "primary", Event("onboarding_step", {team: $/form/team}))',
  'skip = Button(Text("Skip"), "borderless", Event("onboarding_step", {team: []}))',
  '</a2ui>',
].join('\n');

const setupStep = (seen: string): Reply =>
  seen.includes('"team"') ? { text: 'All set. Your workspace is ready.' } : { text: SETUP_TEAM };

export const onboardingReply = (asked: string, seen: string): Reply | null => {
  if (seen.includes('"event":"onboarding_step"')) return setupStep(seen);

  return asked.startsWith('Start setting up') ? { text: SETUP_FOCUS } : null;
};

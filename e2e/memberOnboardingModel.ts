import { z } from 'zod';
import type { Reply } from '../apps/api/src/__tests__/fakeModel';

export interface MemberTurn {
  asked: string;
  seen: string;
  calls: string[];
}

const block = (lines: string[]) => ['<a2ui>', ...lines, '</a2ui>'].join('\n');

const plan = (id: string, start: string, notify: string) =>
  block([
    `surface("${id}")`,
    `root = Plan([{title: "About you", status: "done", note: "Sales · Customers"}, {title: "Start page", status: "${start}"}, {title: "Notifications", status: "${notify}"}])`,
  ]);

const START_PAGE = [
  plan('member-plan-1', 'current', 'todo'),
  block([
    'surface("member-start")',
    '$/form/startPage = []',
    'root = Ask("Where should erxes open for you?", startPage, next, 1, 2, skip)',
    'startPage = ChoicePicker(_, "mutuallyExclusive", [{label: "Contacts", value: "contacts", icon: "users", hint: "Customers and companies"}, {label: "Products", value: "products", icon: "package", hint: "Your catalog"}, {label: "Reports", value: "reports", icon: "chart", hint: "Your numbers"}], $/form/startPage, "cards", other=true)',
    'next = Button(Text("Continue"), "primary", Event("onboarding_step", {startPage: $/form/startPage}))',
    'skip = Button(Text("Skip"), "borderless", Event("onboarding_step", {startPage: []}))',
  ]),
].join('\n\n');

const NOTIFY = [
  plan('member-plan-2', 'done', 'current'),
  block([
    'surface("member-notify")',
    '$/form/notify = []',
    'root = Ask("Where should updates reach you?", notify, next, 2, 2, skip)',
    'notify = ChoicePicker(_, "mutuallyExclusive", [{label: "Inbox only", value: "inbox", icon: "message", hint: "In erxes"}, {label: "Inbox and email", value: "email", icon: "mail", hint: "Also by email"}], $/form/notify, "cards", other=true)',
    'next = Button(Text("Continue"), "primary", Event("onboarding_step", {notify: $/form/notify}))',
    'skip = Button(Text("Skip"), "borderless", Event("onboarding_step", {notify: []}))',
  ]),
].join('\n\n');

const SUMMARY = [
  plan('member-plan-3', 'done', 'done'),
  block([
    'surface("member-summary")',
    'root = Table([{label: "In E2E Org"}, {label: "Status"}], [["Workspace set up by the owner", "Ready"], ["Your start page", "Contacts"], ["Your notifications", "Inbox only"]])',
  ]),
].join('\n\n');

const Pressed = z.object({ context: z.record(z.string(), z.array(z.string())) });

const PRESSED = /\{"event".*$/m;

const picked = (seen: string, key: string) => {
  const json = PRESSED.exec(seen)?.[0];

  if (!json) return null;

  return Pressed.safeParse(JSON.parse(json)).data?.context[key]?.[0] ?? null;
};

const afterTool = (turn: MemberTurn, tool: string, input: Record<string, unknown>, then: string) =>
  turn.calls.includes(tool) ? { text: then } : { tool, input };

const memberStep = (turn: MemberTurn): Reply | null => {
  const { seen } = turn;

  if (seen.includes('"notify"')) {
    const notify = picked(seen, 'notify');

    return notify
      ? afterTool(turn, 'updateNotificationSettings', { email: notify === 'email' }, SUMMARY)
      : { text: SUMMARY };
  }

  if (seen.includes('"startPage"')) {
    const page = picked(seen, 'startPage');

    return page ? afterTool(turn, 'setStartPage', { page }, NOTIFY) : { text: NOTIFY };
  }

  return null;
};

export const memberOnboardingReply = (turn: MemberTurn): Reply | null => {
  if (turn.seen.includes('"event":"onboarding_step"')) return memberStep(turn);

  return turn.asked.startsWith('Start my personal setup') ? { text: START_PAGE } : null;
};

export interface TeamStarter {
  id: 'daily-report' | 'sales-follow-up' | 'support-triage';
  label: string;
  name: string;
  instructions: string;
}

export const TEAM_STARTERS: TeamStarter[] = [
  {
    id: 'daily-report',
    label: 'Daily report',
    name: 'Daily reporter',
    instructions:
      'Summarize new customers, open leads, and paid orders from the last 24 hours. Highlight anything urgent.',
  },
  {
    id: 'sales-follow-up',
    label: 'Sales follow-up',
    name: 'Sales assistant',
    instructions:
      'Check new leads and recent customer activity, add a concise summary note, and flag high-priority contacts.',
  },
  {
    id: 'support-triage',
    label: 'Support triage',
    name: 'Triage assistant',
    instructions:
      'Review incoming customer details, tag the topic clearly, and summarize what needs a person to reply.',
  },
];

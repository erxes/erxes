import type { AssistantAppearance } from '@erxes/core-contract';
import type { Preset } from '../developer/keys/keyDraft';

/** A job an AI employee can be hired for: who does it, its brief and how much it may do. */
export interface TeamStarter {
  id: 'daily-report' | 'sales-follow-up' | 'support-triage' | 'contact-cleanup' | 'account-brief';
  /** The role, which is the name it is hired with. */
  name: string;
  look: AssistantAppearance;
  /** What it does, in one line under the name. */
  text: string;
  instructions: string;
  preset: Extract<Preset, 'read' | 'write'>;
}

export const TEAM_STARTERS: TeamStarter[] = [
  {
    id: 'daily-report',
    name: 'Daily reporter',
    look: { body: 'squircle', color: 'blue', expression: 'attentive' },
    text: 'Sums up new customers, leads and orders each day.',
    preset: 'read',
    instructions:
      'Summarize new customers, open leads, and paid orders from the last 24 hours. Highlight anything urgent.',
  },
  {
    id: 'sales-follow-up',
    name: 'Sales assistant',
    look: { body: 'capsule', color: 'amber', expression: 'excited' },
    text: 'Reviews new leads and flags the ones worth a call.',
    preset: 'write',
    instructions:
      'Check new leads and recent customer activity, add a concise summary note, and flag high-priority contacts.',
  },
  {
    id: 'support-triage',
    name: 'Triage assistant',
    look: { body: 'pebble', color: 'teal', expression: 'happy' },
    text: 'Tags what customers ask and says what needs a person.',
    preset: 'write',
    instructions:
      'Review incoming customer details, tag the topic clearly, and summarize what needs a person to reply.',
  },
  {
    id: 'contact-cleanup',
    name: 'Contact keeper',
    look: { body: 'hexagon', color: 'green', expression: 'curious' },
    text: 'Finds incomplete and duplicate contacts and tidies them.',
    preset: 'write',
    instructions:
      'Look for contacts with a missing name, email or phone and for likely duplicates. Fill in what the record already shows, and list the rest in a note for a person to decide. Never delete a contact.',
  },
  {
    id: 'account-brief',
    name: 'Account briefer',
    look: { body: 'drop', color: 'violet', expression: 'proud' },
    text: "Sums up a customer's history before you meet them.",
    preset: 'read',
    instructions:
      'When given a customer or company, summarize who they are, their recent activity, what is still open, and what to ask next. Keep it under ten lines.',
  },
];

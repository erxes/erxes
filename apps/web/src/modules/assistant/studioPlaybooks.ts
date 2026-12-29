import {
  IconBuilding,
  IconChartBar,
  IconClockPlay,
  IconCompass,
  IconRobotFace,
  IconSparkles,
  IconTag,
  IconUserPlus,
  IconUsersGroup,
  type Icon,
} from '@tabler/icons-react';

export type PlaybookGroup = 'start' | 'data' | 'automate';

export type PlaybookTone = 'indigo' | 'emerald' | 'amber' | 'violet';

export interface PlaybookItem {
  id: string;
  group: PlaybookGroup;
  tone: PlaybookTone;
  icon: Icon;
  titleKey: string;
  titleDefault: string;
  badgeKey: string;
  badgeDefault: string;
  descriptionKey: string;
  descriptionDefault: string;
  promptKey: string;
  promptDefault: string;
}

export const PLAYBOOK_TONES: Record<
  PlaybookTone,
  { accent: string; iconBg: string; badge: string }
> = {
  indigo: {
    accent: 'var(--primary)',
    iconBg: 'bg-primary/12 text-primary-text ring-1 ring-primary/20',
    badge: 'bg-primary/10 text-primary-text',
  },
  emerald: {
    accent: 'var(--success)',
    iconBg: 'bg-success/12 text-success-text ring-1 ring-success/20',
    badge: 'bg-success/10 text-success-text',
  },
  amber: {
    accent: 'var(--warning)',
    iconBg: 'bg-warning/14 text-warning-text ring-1 ring-warning/25',
    badge: 'bg-warning/12 text-warning-text',
  },
  violet: {
    accent: 'var(--info)',
    iconBg: 'bg-info/12 text-info-text ring-1 ring-info/20',
    badge: 'bg-info/10 text-info-text',
  },
};

/** How each card's icon moves once when the member points at the card: as the thing it shows does. */
export const PLAYBOOK_MOVES = new Map<Icon, string>([
  [IconClockPlay, 'glyph-tick'],
  [IconCompass, 'glyph-tick'],
  [IconChartBar, 'glyph-rise'],
  [IconBuilding, 'glyph-rise'],
  [IconTag, 'glyph-swing'],
  [IconRobotFace, 'glyph-swing'],
  [IconUserPlus, 'glyph-hop'],
  [IconUsersGroup, 'glyph-hop'],
  [IconSparkles, 'glyph-hop'],
]);

/** Guided one-click starters grouped by outcome so first-time users know what to expect. */
export const STUDIO_PLAYBOOKS: PlaybookItem[] = [
  {
    id: 'weekly-customers',
    group: 'start',
    tone: 'indigo',
    icon: IconUserPlus,
    titleKey: 'studio.playbooks.weekly-customers.title',
    titleDefault: 'Weekly customer pulse',
    badgeKey: 'studio.badges.read-only',
    badgeDefault: 'Read-only',
    descriptionKey: 'studio.playbooks.weekly-customers.desc',
    descriptionDefault: 'See which customers joined this week — instant, no edits.',
    promptKey: 'suggestion.new-customers',
    promptDefault: 'Which customers were added this week?',
  },
  {
    id: 'monday-routine',
    group: 'start',
    tone: 'emerald',
    icon: IconClockPlay,
    titleKey: 'studio.playbooks.monday-routine.title',
    titleDefault: 'Monday 9:00 lead brief',
    badgeKey: 'studio.badges.routine',
    badgeDefault: 'Routine',
    descriptionKey: 'studio.playbooks.monday-routine.desc',
    descriptionDefault: 'Every Monday at 9:00, summarize new leads automatically.',
    promptKey: 'suggestion.routine',
    promptDefault: 'Every Monday at 9:00, summarize new leads',
  },
  {
    id: 'company-report',
    group: 'start',
    tone: 'amber',
    icon: IconChartBar,
    titleKey: 'studio.playbooks.company-report.title',
    titleDefault: 'Recent company snapshot',
    badgeKey: 'studio.badges.instant',
    badgeDefault: 'Instant',
    descriptionKey: 'studio.playbooks.company-report.desc',
    descriptionDefault: 'Pull your five newest companies into a clear summary.',
    promptKey: 'suggestion.top-companies',
    promptDefault: 'List our five most recent companies',
  },
  {
    id: 'delegate-team',
    group: 'start',
    tone: 'violet',
    icon: IconRobotFace,
    titleKey: 'studio.playbooks.delegate-team.title',
    titleDefault: 'What can my AI team do?',
    badgeKey: 'studio.badges.guide',
    badgeDefault: 'AI team',
    descriptionKey: 'studio.playbooks.delegate-team.desc',
    descriptionDefault: 'Suggest real tasks and routines for your workspace.',
    promptKey: 'studio.playbooks.delegate-team.prompt',
    promptDefault: 'What can you and my AI team automate in this workspace?',
  },
  {
    id: 'data-customers',
    group: 'data',
    tone: 'indigo',
    icon: IconUserPlus,
    titleKey: 'studio.playbooks.weekly-customers.title',
    titleDefault: 'Weekly customer pulse',
    badgeKey: 'studio.badges.read-only',
    badgeDefault: 'Read-only',
    descriptionKey: 'studio.playbooks.weekly-customers.desc',
    descriptionDefault: 'See which customers joined this week — instant, no edits.',
    promptKey: 'suggestion.new-customers',
    promptDefault: 'Which customers were added this week?',
  },
  {
    id: 'data-companies',
    group: 'data',
    tone: 'amber',
    icon: IconBuilding,
    titleKey: 'studio.playbooks.company-report.title',
    titleDefault: 'Recent company snapshot',
    badgeKey: 'studio.badges.read-only',
    badgeDefault: 'Read-only',
    descriptionKey: 'studio.playbooks.company-report.desc',
    descriptionDefault: 'Pull your five newest companies into a clear summary.',
    promptKey: 'suggestion.top-companies',
    promptDefault: 'List our five most recent companies',
  },
  {
    id: 'data-tags',
    group: 'data',
    tone: 'violet',
    icon: IconTag,
    titleKey: 'studio.playbooks.tags.title',
    titleDefault: 'Customer tags audit',
    badgeKey: 'studio.badges.read-only',
    badgeDefault: 'Read-only',
    descriptionKey: 'studio.playbooks.tags.desc',
    descriptionDefault: 'List every tag your team currently uses on customers.',
    promptKey: 'suggestion.tag',
    promptDefault: 'Which tags do we use for customers?',
  },
  {
    id: 'data-team',
    group: 'data',
    tone: 'emerald',
    icon: IconUsersGroup,
    titleKey: 'studio.playbooks.team.title',
    titleDefault: 'Team & AI roster',
    badgeKey: 'studio.badges.read-only',
    badgeDefault: 'Read-only',
    descriptionKey: 'studio.playbooks.team.desc',
    descriptionDefault: 'See everyone in this organization and who owns what.',
    promptKey: 'suggestion.team',
    promptDefault: 'Who is on our team?',
  },
  {
    id: 'auto-monday',
    group: 'automate',
    tone: 'emerald',
    icon: IconClockPlay,
    titleKey: 'studio.playbooks.monday-routine.title',
    titleDefault: 'Monday 9:00 lead brief',
    badgeKey: 'studio.badges.routine',
    badgeDefault: 'Routine',
    descriptionKey: 'studio.playbooks.monday-routine.desc',
    descriptionDefault: 'Every Monday at 9:00, summarize new leads automatically.',
    promptKey: 'suggestion.routine',
    promptDefault: 'Every Monday at 9:00, summarize new leads',
  },
  {
    id: 'auto-daily',
    group: 'automate',
    tone: 'indigo',
    icon: IconSparkles,
    titleKey: 'studio.playbooks.daily-digest.title',
    titleDefault: 'Daily morning summary',
    badgeKey: 'studio.badges.routine',
    badgeDefault: 'Routine',
    descriptionKey: 'studio.playbooks.daily-digest.desc',
    descriptionDefault: 'Set up an AI employee to send a short recap each morning.',
    promptKey: 'studio.playbooks.daily-digest.prompt',
    promptDefault: 'Every morning at 9:00, send me a short summary of new customers and activity',
  },
  {
    id: 'auto-hire',
    group: 'automate',
    tone: 'violet',
    icon: IconRobotFace,
    titleKey: 'studio.playbooks.hire-helper.title',
    titleDefault: 'Design a custom AI employee',
    badgeKey: 'studio.badges.ai-team',
    badgeDefault: 'AI team',
    descriptionKey: 'studio.playbooks.hire-helper.desc',
    descriptionDefault: 'Describe a repetitive task and let the assistant set up an agent.',
    promptKey: 'studio.playbooks.hire-helper.prompt',
    promptDefault: 'Help me design and hire an AI employee for my daily workflow',
  },
  {
    id: 'auto-tour',
    group: 'automate',
    tone: 'amber',
    icon: IconCompass,
    titleKey: 'studio.playbooks.capabilities.title',
    titleDefault: 'Show me what is possible',
    badgeKey: 'studio.badges.guide',
    badgeDefault: 'Walkthrough',
    descriptionKey: 'studio.playbooks.capabilities.desc',
    descriptionDefault: 'Get tailored ideas based on the apps installed here.',
    promptKey: 'suggestion.what-can-you-do',
    promptDefault: 'What can you do?',
  },
];

export const PLAYBOOK_GROUPS: { id: PlaybookGroup; labelKey: string; defaultLabel: string }[] = [
  { id: 'start', labelKey: 'studio.tabs.start', defaultLabel: 'Start here' },
  { id: 'data', labelKey: 'studio.tabs.data', defaultLabel: 'Explore data' },
  { id: 'automate', labelKey: 'studio.tabs.automate', defaultLabel: 'Automate & team' },
];

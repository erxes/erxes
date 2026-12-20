import {
  type Icon,
  IconClock,
  IconListCheck,
  IconPlayerPlay,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { EditableAgentBloub } from './AgentBloub';
import type { TeamAgent } from './chatAgent';
import { KeyNotice, StarterCard } from './EmptyState';

/** A blank chat with an AI employee: its face, its name and what it does. */
export const EmployeeGreeting = ({
  agent,
  editable,
  winking,
}: {
  agent: TeamAgent;
  editable: boolean;
  winking: boolean;
}) => (
  <div className="flex min-h-0 flex-1 flex-col items-center justify-end gap-2 px-6 pb-8 text-center">
    <EditableAgentBloub
      agent={agent}
      canManage={editable}
      size="xl"
      state={winking ? 'wink' : 'idle'}
      follow
      label={agent.name}
    />
    <h1 className="mt-3 line-clamp-2 text-2xl font-semibold tracking-tight text-balance break-words">
      {agent.name}
    </h1>
    <p className="line-clamp-2 max-w-md text-sm text-muted-foreground">{agent.instructions}</p>
  </div>
);

interface Job {
  key: string;
  label: string;
  ask: string;
  icon: Icon;
}

/** What a member asks of an AI employee with one click, so nobody starts from an empty box. */
const JOBS: Job[] = [
  {
    key: 'run',
    label: 'Run your job now',
    ask: 'Do your job once now and show me the result.',
    icon: IconPlayerPlay,
  },
  {
    key: 'preview',
    label: 'Preview what you would do',
    ask: 'Go through your job once and tell me what you would do, step by step. Do not change anything yet.',
    icon: IconListCheck,
  },
  {
    key: 'schedule',
    label: 'Schedule every weekday at 9:00',
    ask: 'Schedule this job to run every weekday at 09:00.',
    icon: IconClock,
  },
  {
    key: 'access',
    label: 'What can you access?',
    ask: 'Summarize what you can access and what workflows you currently run.',
    icon: IconShieldCheck,
  },
];

/** Under the box of a blank chat with an AI employee: jobs to give it, or what it runs on first. */
export const EmployeeStarters = ({
  noKey,
  onPick,
  onWink,
}: {
  noKey: boolean;
  onPick: (text: string) => void;
  onWink: (winking: boolean) => void;
}) => {
  const { t } = useTranslation('assistant', { keyPrefix: 'employee' });

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 pt-3 pb-6">
      {noKey ? (
        <div className="w-full max-w-3xl">
          <KeyNotice />
        </div>
      ) : (
        <ul
          className="grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2"
          aria-label={t('starters', 'Jobs to give it')}
          onPointerOver={() => onWink(true)}
          onPointerLeave={() => onWink(false)}
        >
          {JOBS.map(({ key, label, ask, icon }) => (
            <li key={key}>
              <StarterCard
                icon={icon}
                label={t(key, label)}
                onClick={() => onPick(t(`${key}-ask`, ask))}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

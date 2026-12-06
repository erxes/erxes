import {
  IconBell,
  IconBolt,
  IconChartBar,
  IconChartPie,
  IconFileText,
  IconMessageQuestion,
  IconPencil,
  IconRoute,
  IconSpeakerphone,
  IconTable,
  IconTag,
  IconTags,
  type Icon,
} from '@tabler/icons-react';
import { ToggleGroup } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGreeting } from '~/lib/useGreeting';
import { GENERAL, HaloAvatar, KeyNotice, StarterCard, type Suggestion } from '../EmptyState';

type Job = 'ask' | 'report' | 'change' | 'automate';

const JOBS: Record<Job, { icon: Icon; starters: Suggestion[] }> = {
  ask: { icon: IconMessageQuestion, starters: GENERAL },
  report: {
    icon: IconChartBar,
    starters: [
      ['starter.report-customers', 'Make a report of new customers by month', IconChartBar],
      ['starter.report-companies', 'Make a spreadsheet of our companies by industry', IconTable],
      ['starter.report-tags', 'Show how many customers each tag has', IconChartPie],
      ['starter.report-team', 'Write a document that lists our team', IconFileText],
    ],
  },
  change: {
    icon: IconPencil,
    starters: [
      ['starter.change-vip', 'Create a VIP tag for customers', IconTag],
      ['starter.change-tag-new', "Tag this week's new customers as New", IconTags],
      ['starter.change-broadcast', 'Draft a welcome broadcast for new customers', IconSpeakerphone],
    ],
  },
  automate: {
    icon: IconBolt,
    starters: [
      ['starter.automate-tag', 'Tag new customers as New when they are added', IconBolt],
      ['starter.automate-notify', 'Notify me when a company is added', IconBell],
      ['starter.automate-explain', 'Explain what our automations do', IconRoute],
    ],
  },
};

const JOB_ORDER: Job[] = ['ask', 'report', 'change', 'automate'];

export const PageGreeting = ({ winking }: { winking: boolean }) => {
  const { t } = useTranslation('assistant');
  const { greeting } = useGreeting();

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-end gap-3 px-6 pb-8 text-center">
      <HaloAvatar size={64} winking={winking} />
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-balance">{greeting}</h1>
      <p className="text-sm text-muted-foreground">{t('empty.title', 'How can I help?')}</p>
    </div>
  );
};

/** The page's starters, grouped by the job they do: ask, make a report, change data, automate. */
export const Starters = ({
  noKey,
  onPick,
  onWink,
}: {
  noKey: boolean;
  onPick: (text: string) => void;
  onWink: (winking: boolean) => void;
}) => {
  const { t } = useTranslation('assistant');
  const [job, setJob] = useState<Job>('ask');

  const jobLabels: Record<Job, string> = {
    ask: t('job.ask', 'Ask'),
    report: t('job.report', 'Report'),
    change: t('job.change', 'Change'),
    automate: t('job.automate', 'Automate'),
  };

  if (noKey) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center px-6 pt-4 pb-6">
        <div className="w-full max-w-3xl">
          <KeyNotice />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto px-6 pt-4 pb-8">
      <ToggleGroup
        variant="pill"
        aria-label={t('empty.suggestions', 'Suggestions')}
        value={[job]}
        onValueChange={(next) => {
          const [picked] = next;

          if (picked) setJob(picked);
        }}
      >
        {JOB_ORDER.map((key) => {
          const JobIcon = JOBS[key].icon;

          return (
            <ToggleGroup.Item key={key} value={key} aria-label={jobLabels[key]}>
              <JobIcon aria-hidden />
              {jobLabels[key]}
            </ToggleGroup.Item>
          );
        })}
      </ToggleGroup>
      <ul
        key={job}
        className="grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2"
        aria-label={jobLabels[job]}
        onPointerOver={() => onWink(true)}
        onPointerLeave={() => onWink(false)}
      >
        {JOBS[job].starters.map(([key, text, Glyph], index) => (
          <li
            key={key}
            className="animate-appear"
            style={{ '--appear-delay': `${index * 50}ms`, '--appear-y': '4px' }}
          >
            <StarterCard icon={Glyph} label={t(key, text)} onClick={() => onPick(t(key, text))} />
          </li>
        ))}
      </ul>
    </div>
  );
};

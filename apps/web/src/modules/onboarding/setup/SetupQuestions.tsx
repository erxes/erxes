import { IconArrowLeft, IconArrowRight, IconCheck, IconSparkles } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Attachments } from '~/modules/assistant/useAttachments';
import { ONBOARDING_NS } from '../i18n';
import type { SetupAnswers } from './answers';
import { ChannelsQuestion, FocusQuestion, SourceQuestion, useQuestionTitles } from './questions';

const QUESTIONS = [FocusQuestion, SourceQuestion, ChannelsQuestion];

const answered = (index: number, answers: SetupAnswers, attachments: Attachments) => {
  if (attachments.uploading) return false;

  if (index === 0) return answers.focus !== null;

  if (index !== 1) return true;

  const files = attachments.files.length > 0;

  if (answers.source === 'tool') return answers.tool.trim() !== '' || files;

  return answers.source === 'fresh' || (answers.source === 'files' && files);
};

const PlanRow = ({ label, value }: { label: string; value: string | null }) => (
  <li data-done={value !== null || undefined} className="group flex items-start gap-2.5 text-sm">
    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-transparent group-data-done:border-success group-data-done:bg-success group-data-done:text-white">
      <IconCheck className="size-3" stroke={3} />
    </span>
    <span className="flex min-w-0 flex-col">
      <span className="text-muted-foreground group-data-done:text-foreground">{label}</span>
      {value && <span className="truncate text-xs text-muted-foreground">{value}</span>}
    </span>
  </li>
);

const PlanRail = ({ answers, files }: { answers: SetupAnswers; files: number }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { focus, size, source, tool, channels } = answers;
  const where = source === 'tool' && tool.trim() ? tool.trim() : source && t(`source-${source}`);

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-background p-4">
      <h2 className="text-sm font-semibold">{t('plan-title')}</h2>
      <ul className="flex flex-col gap-2.5" aria-label={t('plan-title')}>
        <PlanRow label={t('ready-profile')} value="" />
        <PlanRow
          label={t('plan-business')}
          value={
            focus && [t(`focus-${focus}`), size && t(`size-${size}`)].filter(Boolean).join(' · ')
          }
        />
        <PlanRow
          label={t('plan-customers')}
          value={
            where
              ? [where, files > 0 && t('plan-files', { count: files })].filter(Boolean).join(' · ')
              : null
          }
        />
        <PlanRow
          label={t('plan-channels')}
          value={channels.length ? channels.map((key) => t(`channel-${key}`)).join(', ') : null}
        />
      </ul>
    </section>
  );
};

export const SetupQuestions = ({
  answers,
  onAnswers,
  attachments,
  busy,
  onSubmit,
  onSkip,
}: {
  answers: SetupAnswers;
  onAnswers: (patch: Partial<SetupAnswers>) => void;
  attachments: Attachments;
  busy: boolean;
  onSubmit: () => void;
  onSkip: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const titles = useQuestionTitles();
  const [index, setIndex] = useState(0);
  const Question = QUESTIONS[index] ?? FocusQuestion;
  const last = index === QUESTIONS.length - 1;
  const ready = answered(index, answers, attachments);

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-start gap-4 lg:grid-cols-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();

          if (!ready || busy) return;

          if (last) onSubmit();
          else setIndex(index + 1);
        }}
        className="flex flex-col gap-5 rounded-2xl border bg-background p-6 shadow-sm lg:col-span-2"
      >
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">
            {t('question-of', { current: index + 1, total: QUESTIONS.length })}
          </span>
          <h2 className="text-xl font-semibold tracking-tight">{titles[index]}</h2>
        </div>
        <Question answers={answers} onAnswers={onAnswers} attachments={attachments} />
        <div className="mt-auto flex items-center gap-2 pt-2">
          {index > 0 ? (
            <Button type="button" variant="ghost" onClick={() => setIndex(index - 1)}>
              <IconArrowLeft />
              {t('back')}
            </Button>
          ) : (
            <Button type="button" variant="ghost" tone="muted" disabled={busy} onClick={onSkip}>
              {t('skip-setup')}
            </Button>
          )}
          <Button type="submit" size="lg" className="ml-auto" disabled={!ready || busy}>
            {busy && <Spinner size="sm" />}
            {last ? t('build') : t('continue')}
            {last ? <IconSparkles /> : <IconArrowRight />}
          </Button>
        </div>
      </form>
      <aside className="flex flex-col gap-3">
        <PlanRail answers={answers} files={attachments.files.length} />
      </aside>
    </div>
  );
};

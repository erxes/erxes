import {
  IconBrandMessenger,
  IconBrandTelegram,
  IconBriefcase,
  IconBuildingStore,
  IconChartFunnel,
  IconFileSpreadsheet,
  IconHeadset,
  IconMail,
  IconMessageCircle,
  IconPhone,
  IconPlugConnected,
  IconSparkles,
  type Icon,
} from '@tabler/icons-react';
import { Input, Label } from 'erxes-ui';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '~/modules/auth/session';
import type { Attachments } from '~/modules/assistant/useAttachments';
import { ONBOARDING_NS } from '../i18n';
import {
  CHANNELS,
  type Channel,
  FOCUS_AREAS,
  type FocusArea,
  KNOWN_TOOLS,
  SOURCES,
  type SetupAnswers,
  type Source,
  TEAM_SIZES,
} from './answers';
import { FileDrop } from './FileDrop';
import { OptionCards } from './OptionCards';

type QuestionProps = {
  answers: SetupAnswers;
  onAnswers: (patch: Partial<SetupAnswers>) => void;
  attachments: Attachments;
};

const FOCUS_ICONS: Record<FocusArea, Icon> = {
  sales: IconChartFunnel,
  support: IconHeadset,
  commerce: IconBuildingStore,
  agency: IconBriefcase,
};

const SOURCE_ICONS: Record<Source, Icon> = {
  tool: IconPlugConnected,
  files: IconFileSpreadsheet,
  fresh: IconSparkles,
};

const CHANNEL_ICONS: Record<Channel, Icon> = {
  messenger: IconBrandMessenger,
  email: IconMail,
  telegram: IconBrandTelegram,
  phone: IconPhone,
  website: IconMessageCircle,
};

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-3">
    <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
    {children}
  </section>
);

export const FocusQuestion = ({ answers, onAnswers }: QuestionProps) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <>
      <OptionCards
        label={t('q-focus-label')}
        options={FOCUS_AREAS.map((key) => ({
          key,
          label: t(`focus-${key}`),
          hint: t(`focus-${key}-hint`),
          icon: FOCUS_ICONS[key],
        }))}
        selected={answers.focus ? [answers.focus] : []}
        onPick={(focus) => onAnswers({ focus })}
      />
      <Section title={t('q-size')}>
        <OptionCards
          compact
          label={t('q-size')}
          options={TEAM_SIZES.map((key) => ({ key, label: t(`size-${key}`) }))}
          selected={answers.size ? [answers.size] : []}
          onPick={(size) => onAnswers({ size })}
        />
      </Section>
    </>
  );
};

const ToolField = ({ answers, onAnswers }: Omit<QuestionProps, 'attachments'>) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const id = useId();

  return (
    <div className="flex flex-col gap-2">
      <Label variant="plain" htmlFor={id}>
        {t('tool-label')}
      </Label>
      <Input
        id={id}
        value={answers.tool}
        maxLength={100}
        placeholder={t('tool-placeholder')}
        onChange={(event) => onAnswers({ tool: event.target.value })}
      />
      <OptionCards
        compact
        label={t('tool-label')}
        options={KNOWN_TOOLS.map((key) => ({ key, label: key }))}
        selected={KNOWN_TOOLS.filter((tool) => tool === answers.tool.trim())}
        onPick={(tool) => onAnswers({ tool })}
      />
    </div>
  );
};

export const SourceQuestion = ({ answers, onAnswers, attachments }: QuestionProps) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <>
      <OptionCards
        label={t('q-source')}
        options={SOURCES.map((key) => ({
          key,
          label: t(`source-${key}`),
          hint: t(`source-${key}-hint`),
          icon: SOURCE_ICONS[key],
        }))}
        selected={answers.source ? [answers.source] : []}
        onPick={(source) => {
          if (source === 'fresh') attachments.clear();

          onAnswers({ source });
        }}
      />
      {answers.source === 'tool' && (
        <>
          <ToolField answers={answers} onAnswers={onAnswers} />
          <FileDrop label={t('drop-export')} attachments={attachments} />
        </>
      )}
      {answers.source === 'files' && <FileDrop label={t('drop-files')} attachments={attachments} />}
    </>
  );
};

export const ChannelsQuestion = ({ answers, onAnswers }: QuestionProps) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <OptionCards
      multiple
      label={t('q-channels')}
      options={CHANNELS.map((key) => ({
        key,
        label: t(`channel-${key}`),
        icon: CHANNEL_ICONS[key],
      }))}
      selected={answers.channels}
      onPick={(channel) =>
        onAnswers({
          channels: answers.channels.includes(channel)
            ? answers.channels.filter((key) => key !== channel)
            : [...answers.channels, channel],
        })
      }
    />
  );
};

export const useQuestionTitles = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();

  return [t('q-focus', { organization: organization.name }), t('q-source'), t('q-channels')];
};

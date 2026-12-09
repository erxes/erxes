import { IconArrowLeft, IconArrowRight, IconPencil } from '@tabler/icons-react';
import { Button, Input } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type OptionCard, OptionCards } from '~/components/OptionCards';
import { useSession } from '~/modules/auth/session';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import {
  answered,
  described,
  NOTHING_PICKED,
  OTHER,
  type Picked,
  toggled,
  useFocusOptions,
} from './basicsChoices';

const Question = ({
  step,
  title,
  options,
  picked,
  multiple,
  onPicked,
  onSend,
  footer,
}: {
  step: number;
  title: string;
  options: OptionCard<string>[];
  picked: Picked;
  multiple: boolean;
  onPicked: (picked: Picked) => void;
  onSend: () => void;
  footer: React.ReactNode;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const writing = picked.keys.includes(OTHER);

  return (
    <section aria-label={title} className="flex w-full min-w-0 flex-col gap-8">
      <header className="flex flex-col gap-3">
        <p className="text-sm font-medium text-primary-text tabular-nums">
          {t('basics-step', { step })}
        </p>
        <h2 className="text-2xl leading-tight font-semibold tracking-tight text-balance">
          {title}
        </h2>
      </header>
      <div className="@container flex flex-col gap-3">
        <OptionCards
          label={title}
          multiple={multiple}
          options={[...options, { key: OTHER, label: t('basics-other'), icon: IconPencil }]}
          selected={picked.keys}
          arrowsPick={false}
          onPick={(key) => {
            const next = toggled(picked, key, multiple);

            onPicked(next);

            if (!multiple && key !== OTHER) onSend();
          }}
        />
        {writing && (
          <Input
            ref={(input) => input?.focus()}
            value={picked.other}
            maxLength={120}
            placeholder={t('basics-other-placeholder')}
            aria-label={t('basics-other-placeholder')}
            onChange={(event) => onPicked({ ...picked, other: event.target.value })}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || !answered(picked)) return;

              event.preventDefault();
              onSend();
            }}
          />
        )}
      </div>
      {footer}
    </section>
  );
};

export const Basics = ({ onDone }: { onDone: (message: string) => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const flow = useOnboardingFlow();
  const focusOptions = useFocusOptions();
  const [step, setStep] = useState<1 | 2>(1);
  const [who, setWho] = useState(NOTHING_PICKED);
  const [focus, setFocus] = useState(NOTHING_PICKED);

  const whoOptions = flow.who.choices.map(({ key, icon }) => ({
    key,
    icon,
    label: t(`basics-${key}`),
    hint: t(`basics-${key}-hint`),
  }));

  const finish = () =>
    onDone(
      t(flow.start, {
        organization: organization.name,
        who: described(who, whoOptions),
        focus: described(focus, focusOptions),
      }),
    );

  if (step === 1) {
    return (
      <Question
        key="who"
        step={1}
        title={t(flow.who.title, { organization: organization.name })}
        options={whoOptions}
        picked={who}
        multiple={false}
        onPicked={setWho}
        onSend={() => setStep(2)}
        footer={
          who.keys.includes(OTHER) && (
            <footer className="flex justify-end">
              <Button size="lg" disabled={!answered(who)} onClick={() => setStep(2)}>
                {t('continue')}
                <IconArrowRight />
              </Button>
            </footer>
          )
        }
      />
    );
  }

  return (
    <Question
      key="focus"
      step={2}
      title={t(flow.focus)}
      options={focusOptions}
      picked={focus}
      multiple
      onPicked={setFocus}
      onSend={finish}
      footer={
        <footer className="flex items-center gap-3">
          <Button size="lg" variant="ghost" onClick={() => setStep(1)}>
            <IconArrowLeft />
            {t('basics-back')}
          </Button>
          <Button size="lg" className="ml-auto" disabled={!answered(focus)} onClick={finish}>
            {t('basics-make-plan')}
            <IconArrowRight />
          </Button>
        </footer>
      }
    />
  );
};

import { IconArrowRight, IconPencil } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Input, Spinner, toast } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { messageOf, orpc } from '@erxes/core-contract/client';
import { type OptionCard, OptionCards } from '~/components/OptionCards';
import { useSession } from '~/modules/auth/session';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { useOnboardingFlow } from '../flow';
import { ONBOARDING_NS } from '../i18n';
import { answered, described, OTHER, type Picked } from '../setup/basicsChoices';
import { pluginCardsFirst, usePluginCards } from '../setup/pluginChoices';
import { onboardingWhoState, useOnboardingScope } from '../state/onboardingState';
import { Question } from './Question';

export const useWhoOptions = (): OptionCard<string>[] => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { who } = useOnboardingFlow();

  const coreCards = who.choices.map(({ key, icon }) => ({
    key,
    icon,
    label: t(`basics-${key}`),
    hint: t(`basics-${key}-hint`),
  }));

  return [
    ...pluginCardsFirst(usePluginCards(who.slot), coreCards),
    { key: OTHER, label: t('basics-other'), icon: IconPencil },
  ];
};

export const SaveButton = ({ saving, disabled }: { saving: boolean; disabled?: boolean }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <Button type="submit" size="lg" disabled={saving || disabled}>
      {saving ? <Spinner size="sm" /> : <IconArrowRight />}
      {t('continue')}
    </Button>
  );
};

const useSaveFailed = () => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (error: unknown) =>
    toast({ title: t('save-failed'), description: messageOf(error), variant: 'destructive' });
};

export const WhoStep = ({ onNext, onBack }: { onNext: () => void; onBack: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const { who } = useOnboardingFlow();
  const options = useWhoOptions();
  const { loading } = usePlugins();
  const [stored, setPicked] = useAtom(onboardingWhoState(useOnboardingScope()));
  const onError = useSaveFailed();
  const save = useMutation(orpc.assistant.saveMemory.mutationOptions({ onError }));

  const picked = {
    ...stored,
    keys: stored.keys.filter((key) => options.some((option) => option.key === key)),
  };

  const writing = picked.keys.includes(OTHER);

  const send = (answer: Picked) => {
    if (!answered(answer) || save.isPending) return;

    save.mutate({ key: who.memory, content: described(answer, options) }, { onSuccess: onNext });
  };

  if (loading) return <Spinner />;

  return (
    <Question
      title={t(who.title, { organization: organization.name })}
      onBack={onBack}
      onSubmit={() => send(picked)}
      actions={<SaveButton saving={save.isPending} disabled={!answered(picked)} />}
    >
      <OptionCards
        label={t(who.title, { organization: organization.name })}
        options={options}
        selected={picked.keys}
        disabled={save.isPending}
        arrowsPick={false}
        onPick={(key) => {
          const next = { ...picked, keys: [key] };

          setPicked(next);

          if (key !== OTHER) send(next);
        }}
      />
      {writing && (
        <Input
          ref={(input) => input?.focus()}
          value={picked.other}
          maxLength={120}
          disabled={save.isPending}
          placeholder={t('basics-other-placeholder')}
          aria-label={t('basics-other-placeholder')}
          onChange={(event) => setPicked({ ...picked, other: event.target.value })}
        />
      )}
    </Question>
  );
};

import { IconArrowRight, IconMail, IconMessage, IconSparkles } from '@tabler/icons-react';
import { Button, Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OptionCards } from '~/components/OptionCards';
import { lazyNamed } from '~/lib/lazyNamed';
import { hasAiProvider, useAssistantProviders } from '~/modules/assistant/providers';
import { useAskAssistant } from '~/modules/assistant/useAskAssistant';
import { useSession } from '~/modules/auth/session';
import { useNotificationSettings } from '~/modules/notifications/useNotifications';
import { ONBOARDING_NS } from '../i18n';
import { described } from '../setup/basicsChoices';
import { isConcrete, useGoalChoice } from '../setup/goalChoices';
import { onboardingWhoState, useOnboardingScope } from '../state/onboardingState';
import type { useFinishOnboarding } from '../useFinishOnboarding';
import { InviteCard } from './InviteCard';
import { LookupFailed } from './LookupFailed';
import { Question } from './Question';
import { useWhoOptions } from './WhoStep';

const ConnectAiCard = lazyNamed(() => import('./ConnectAiCard'), 'ConnectAiCard');

type Finish = ReturnType<typeof useFinishOnboarding>;

const EnterWorkspace = ({ finish, disabled }: { finish: Finish; disabled?: boolean }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const entering = finish.isPending && finish.variables.via === 'enter';

  return (
    <Button
      type="button"
      size="pill"
      disabled={finish.isPending || disabled}
      onClick={() => finish.mutate({ via: 'enter' })}
    >
      {t('enter-workspace')}
      {entering ? <Spinner size="sm" /> : <IconArrowRight />}
    </Button>
  );
};

const useSetupAsk = () => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { organization } = useSession();
  const who = described(useAtomValue(onboardingWhoState(useOnboardingScope())), useWhoOptions());
  const { saved: goal } = useGoalChoice();

  return [
    t('ai-setup-ask', { organization: organization.name }),
    ...(who ? [t('ai-setup-ask-who', { who })] : []),
    ...(isConcrete(goal) ? [t('ai-setup-ask-goal', { goal: goal.label })] : []),
  ].join(' ');
};

const SetUpWithAi = ({ finish }: { finish: Finish }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const ask = useAskAssistant();
  const text = useSetupAsk();
  const asking = finish.isPending && finish.variables.via === 'ai';

  if (!ask) return null;

  return (
    <Button
      type="button"
      size="pill"
      variant="outline"
      tone="primary"
      disabled={finish.isPending}
      onClick={() =>
        void finish.mutateAsync({ via: 'ai' }).then(
          () => ask(text),
          () => undefined,
        )
      }
    >
      {asking ? <Spinner size="sm" /> : <IconSparkles />}
      {t('ai-setup')}
    </Button>
  );
};

export const TeamStep = ({ finish, onBack }: { finish: Finish; onBack: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const providers = useAssistantProviders();
  const hasAi = hasAiProvider(providers.data);

  return (
    <Question
      title={t('team-title')}
      narrow
      onBack={onBack}
      actions={
        <>
          {hasAi && <SetUpWithAi finish={finish} />}
          <EnterWorkspace finish={finish} />
        </>
      }
    >
      <LookupFailed queries={[providers]} />
      <InviteCard />
      {providers.isSuccess && !hasAi && (
        <Suspense fallback={<Spinner />}>
          <ConnectAiCard />
        </Suspense>
      )}
    </Question>
  );
};

type Updates = 'inbox' | 'email';

export const UpdatesStep = ({ finish, onBack }: { finish: Finish; onBack: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { settings, error, refetch, update } = useNotificationSettings();
  const [tapped, setTapped] = useState<Updates | null>(null);
  const saved: Updates | null = settings ? (settings.email ? 'email' : 'inbox') : null;
  const picked = tapped ?? saved;

  return (
    <Question
      title={t('basics-updates')}
      onBack={onBack}
      actions={<EnterWorkspace finish={finish} disabled={update.isPending} />}
    >
      <LookupFailed queries={[{ isError: error !== null, error, refetch }]} />
      <OptionCards
        look="row"
        label={t('basics-updates')}
        options={[
          {
            key: 'inbox',
            label: t('updates-inbox'),
            hint: t('updates-inbox-hint'),
            icon: IconMessage,
          },
          {
            key: 'email',
            label: t('updates-email'),
            hint: t('updates-email-hint'),
            icon: IconMail,
          },
        ]}
        selected={picked ? [picked] : []}
        disabled={update.isPending || !settings}
        arrowsPick={false}
        onPick={(key) => {
          setTapped(key);
          update.mutate({ email: key === 'email' }, { onError: () => setTapped(null) });
        }}
      />
    </Question>
  );
};

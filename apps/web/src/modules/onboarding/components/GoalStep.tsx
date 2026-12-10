import { Spinner } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { OptionCards } from '~/components/OptionCards';
import { useCan } from '~/modules/auth/session';
import { usePlugins } from '~/modules/plugins/usePlugins';
import { ONBOARDING_NS } from '../i18n';
import { useGoalChoice } from '../setup/goalChoices';
import { useSaveAnswer } from '../useSaveAnswer';
import { Question } from './Question';
import { SaveButton } from './SaveButton';

export const GoalStep = ({ onNext, onBack }: { onNext: () => void; onBack: () => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { options, picked, choose } = useGoalChoice();
  const { loading } = usePlugins();
  const canChat = useCan()('assistant.chat');
  const save = useSaveAnswer();

  const send = () => {
    if (!picked || save.isPending) return;

    choose(picked.key);

    if (canChat) save.mutate({ key: 'first_goal', content: picked.label }, { onSuccess: onNext });
    else onNext();
  };

  if (loading) return <Spinner />;

  return (
    <Question
      title={t('basics-goal')}
      onBack={onBack}
      onSubmit={send}
      actions={<SaveButton saving={save.isPending} disabled={!picked} />}
    >
      <OptionCards
        look="row"
        label={t('basics-goal')}
        options={options}
        selected={picked ? [picked.key] : []}
        disabled={save.isPending}
        arrowsPick={false}
        onPick={choose}
        onConfirm={send}
      />
    </Question>
  );
};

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

export const GoalStep = ({
  goal,
  onGoal,
  onNext,
  onBack,
}: {
  goal: string | null;
  onGoal: (goal: string) => void;
  onNext: () => void;
  onBack: () => void;
}) => {
  const { t } = useTranslation(ONBOARDING_NS);
  const { options, picked, confirm } = useGoalChoice(goal);
  const { loading } = usePlugins();
  const canChat = useCan()('assistant.chat');
  const save = useSaveAnswer('first_goal');

  const send = () => {
    if (save.isPending) return;

    if (!picked) {
      onNext();

      return;
    }

    if (!canChat) {
      confirm(picked.key);
      onNext();

      return;
    }

    void save.mutateAsync(picked.label, { onSuccess: onNext }).then(
      () => confirm(picked.key),
      () => undefined,
    );
  };

  if (loading) return <Spinner />;

  return (
    <Question
      title={t('basics-goal')}
      onBack={onBack}
      onSubmit={send}
      actions={<SaveButton saving={save.isPending} skip={!picked} />}
    >
      <OptionCards
        look="row"
        label={t('basics-goal')}
        options={options}
        selected={picked ? [picked.key] : []}
        disabled={save.isPending}
        arrowsPick={false}
        onPick={onGoal}
        onConfirm={send}
      />
    </Question>
  );
};

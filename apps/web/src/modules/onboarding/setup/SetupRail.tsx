import { useTranslation } from 'react-i18next';
import { PlanSteps } from '~/modules/assistant/ui/components/plan';
import { ONBOARDING_NS } from '../i18n';

export const SetupRail = ({ onSlot }: { onSlot: (element: HTMLElement | null) => void }) => {
  const { t } = useTranslation(ONBOARDING_NS);

  return (
    <aside className="flex shrink-0 flex-col gap-5 border-b bg-muted/30 p-6 lg:w-60 lg:border-r lg:border-b-0">
      <h2 className="text-xs font-medium text-muted-foreground">{t('plan-title')}</h2>
      <div ref={onSlot} className="peer empty:hidden" />
      <div className="hidden peer-empty:block">
        <PlanSteps
          working={false}
          steps={[
            { title: t('plan-basics'), status: 'current' },
            { title: t('plan-yours'), status: 'todo' },
          ]}
        />
      </div>
    </aside>
  );
};

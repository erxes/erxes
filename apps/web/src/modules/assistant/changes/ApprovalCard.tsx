import type { AssistantChange, ChangeDecision } from '@erxes/core-contract';
import { IconShieldQuestion } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

type Asked = Pick<AssistantChange, 'effect' | 'facts'>;

/** What the change does and why it asks. */
export const ApprovalFacts = ({ effect, facts }: Asked) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm">
      {facts.length > 0 && (
        <dl className="flex flex-col gap-1">
          {facts.map(({ label, value }) => (
            <div key={label} className="flex gap-3">
              <dt className="w-24 shrink-0 truncate text-muted-foreground">{label}</dt>
              <dd className="min-w-0 flex-1 wrap-anywhere whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-xs text-muted-foreground">
        {effect === 'permanent'
          ? t('changes.permanent', 'Deleted for good: nobody can undo it')
          : t('changes.outside', 'Leaves erxes: nobody can undo it')}
      </p>
    </div>
  );
};

export const ApprovalButtons = ({
  disabled,
  onDecide,
  children,
}: {
  disabled: boolean;
  onDecide: (decision: ChangeDecision) => void;
  children?: React.ReactNode;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button size="sm" disabled={disabled} onClick={() => onDecide('approve')}>
        {t('changes.approve', 'Approve')}
      </Button>
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => onDecide('always')}>
        {t('changes.always', 'Always allow')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        tone="muted"
        disabled={disabled}
        onClick={() => onDecide('decline')}
      >
        {t('changes.decline', 'Decline')}
      </Button>
      {children}
    </div>
  );
};

export const ApprovalCard = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section
    aria-label={title}
    className="flex min-w-0 flex-col gap-3 rounded-xl border border-warning/50 bg-card px-4 py-3 action-enter"
  >
    <h3 className="flex min-w-0 items-start gap-2 text-sm font-medium">
      <IconShieldQuestion aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-text" />
      <span className="min-w-0">{title}</span>
    </h3>
    {children}
  </section>
);

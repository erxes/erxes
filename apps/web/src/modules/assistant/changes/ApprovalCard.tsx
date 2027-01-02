import type { AssistantChange, ChangeDecision, ChangeEffect } from '@erxes/core-contract';
import { IconSend, IconTrash } from '@tabler/icons-react';
import { Button, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

type Fact = AssistantChange['facts'][number];

interface Asked {
  title: string;
  effect: ChangeEffect | null;
  facts: Fact[];
}

const LONG = 80;

/** The title around the one record the change names, which then needs no row of its own. */
const aroundName = (title: string, [fact, ...more]: Fact[]) => {
  if (!fact || more.length) return null;

  const start = title.indexOf(fact.value);
  const before = title.slice(0, Math.max(start, 0));
  const after = title.slice(start + fact.value.length);
  const partOfWord = /[\p{L}\p{N}]$/u.test(before) || /^[\p{L}\p{N}]/u.test(after);

  return start === -1 || partOfWord ? null : { before, name: fact.value, after };
};

/** What the change sends. A message or another long text takes the full width under its label. */
const Facts = ({ facts }: { facts: Fact[] }) => (
  <dl className="flex flex-col gap-2 rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
    {facts.map(({ label, value }) => (
      <div
        key={label}
        className={cn('flex min-w-0', value.length > LONG ? 'flex-col gap-0.5' : 'gap-3')}
      >
        <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
        <dd className="min-w-0 flex-1 wrap-anywhere whitespace-pre-line">{value}</dd>
      </div>
    ))}
  </dl>
);

/** What an agent asks to do, and why it asks. */
export const ApprovalBody = ({ title, effect, facts }: Asked) => {
  const { t } = useTranslation('assistant');
  const named = aroundName(title, facts);
  const permanent = effect === 'permanent';
  const Icon = permanent ? IconTrash : IconSend;

  return (
    <>
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-full',
            permanent
              ? 'bg-destructive/10 text-destructive-text'
              : 'bg-warning/10 text-warning-text',
          )}
        >
          <Icon aria-hidden className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-medium wrap-anywhere">
            {named ? (
              <>
                {named.before}
                <mark className="rounded bg-muted box-decoration-clone px-1 py-0.5 text-foreground">
                  {named.name}
                </mark>
                {named.after}
              </>
            ) : (
              title
            )}
          </h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {permanent
              ? t('changes.permanent', 'You can’t undo this')
              : t('changes.outside', 'This leaves erxes, so you can’t undo it')}
          </p>
        </div>
      </div>
      {!named && facts.length > 0 && <Facts facts={facts} />}
    </>
  );
};

export const ApprovalButtons = ({
  effect,
  disabled,
  onDecide,
  children,
}: {
  effect: Asked['effect'];
  disabled: boolean;
  onDecide: (decision: ChangeDecision) => void;
  children?: React.ReactNode;
}) => {
  const { t } = useTranslation('assistant');

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        variant={effect === 'permanent' ? 'destructive' : 'default'}
        disabled={disabled}
        onClick={() => onDecide('approve')}
      >
        {t('changes.approve', 'Approve')}
      </Button>
      <Button variant="outline" disabled={disabled} onClick={() => onDecide('decline')}>
        {t('changes.decline', 'Decline')}
      </Button>
      <div className="ml-auto flex items-center gap-1.5">
        <Button variant="ghost" tone="muted" disabled={disabled} onClick={() => onDecide('always')}>
          {t('changes.always', 'Always allow')}
        </Button>
        {children}
      </div>
    </div>
  );
};

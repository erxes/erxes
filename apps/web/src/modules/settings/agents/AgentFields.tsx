import type { AgentSettings } from '@erxes/core-contract';
import { IconInfoCircle } from '@tabler/icons-react';
import { Form, IconTip, Input, Label, Textarea } from 'erxes-ui';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';

export const InfoTip = ({ label }: { label: string }) => (
  <IconTip label={label}>
    <button type="button" aria-label={label} className="text-muted-foreground">
      <IconInfoCircle aria-hidden className="size-4" />
    </button>
  </IconTip>
);

export type Brief = Pick<AgentSettings, 'name' | 'instructions'>;

/** Its name and its job, written as a member would brief a new colleague. */
export const BriefFields = ({
  draft,
  team,
  face,
  onChange,
  children,
}: {
  draft: Brief;
  team: boolean;
  face: ReactNode;
  onChange: (draft: Brief) => void;
  /** Under the fields: its save button. */
  children: ReactNode;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const id = useId();

  return (
    <Form.Section
      title={t('brief-title', 'Brief it')}
      description={
        team
          ? t(
              'brief-text-team',
              'Optional starting guidance. You can also just tell it what to do in chat and it will remember.',
            )
          : t(
              'brief-text',
              'Write it the way you would brief a new colleague: what to check, what to do, what to leave to people.',
            )
      }
      action={face}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-name`}>{t('its-name', 'Its name')}</Label>
        <Input
          id={`${id}-name`}
          value={draft.name}
          maxLength={100}
          placeholder={
            team
              ? t('name-placeholder-team', 'Accountant')
              : t('name-placeholder', 'Shop assistant')
          }
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-job`}>
          {team ? t('its-job-optional', 'What it does (optional)') : t('its-job', 'What it does')}
        </Label>
        <Textarea
          id={`${id}-job`}
          value={draft.instructions}
          maxLength={12_000}
          rows={8}
          placeholder={
            team
              ? t(
                  'instructions-placeholder-team',
                  'Each morning, check unpaid invoices and remind the owner of each one.',
                )
              : t(
                  'instructions-placeholder',
                  'Answer questions about our products in short messages. Never invent prices.',
                )
          }
          onChange={(event) => onChange({ ...draft, instructions: event.target.value })}
        />
      </div>
      {children}
    </Form.Section>
  );
};

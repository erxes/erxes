import type { AssistantAppearance } from '@erxes/core-contract';
import { Badge, Button, Textarea } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AgentBloub, PickableBloub } from '~/modules/assistant/AgentBloub';
import { roleName } from './roleName';
import type { TeamStarter } from './teamStarters';
import type { Job } from './useHire';

interface HireProps {
  pending: boolean;
  onHire: (job: Job) => void;
}

/** Someone to hire: their face, how much they may do, who they are and the one button. */
const JobCard = ({
  face,
  preset,
  name,
  hireLabel,
  disabled,
  onHire,
  children,
}: {
  face: ReactNode;
  preset: Job['preset'];
  name: string;
  hireLabel?: string;
  disabled: boolean;
  onHire: () => void;
  children: ReactNode;
}) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const { t: accessT } = useTranslation('settings', { keyPrefix: 'api-keys.form' });

  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        {face}
        <Badge variant="secondary">
          {preset === 'read'
            ? accessT('read-only', 'Read only')
            : accessT('read-write', 'Read and write')}
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-1">
        <h2 className="truncate text-sm font-semibold">{name}</h2>
        {children}
      </div>
      <Button variant="outline" aria-label={hireLabel} disabled={disabled} onClick={onHire}>
        {t('hire-unnamed', 'Hire')}
      </Button>
    </li>
  );
};

export const StarterCard = ({ starter, pending, onHire }: HireProps & { starter: TeamStarter }) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const name = t(`starter.${starter.id}`, starter.name);

  return (
    <JobCard
      face={<AgentBloub appearance={starter.look} size="lg" />}
      preset={starter.preset}
      name={name}
      hireLabel={t('hire', 'Hire {{name}}', { name })}
      disabled={pending}
      onHire={() => onHire({ ...starter, name })}
    >
      <p className="text-sm text-muted-foreground">
        {t(`starter-text.${starter.id}`, starter.text)}
      </p>
    </JobCard>
  );
};

const OWN_LOOK: AssistantAppearance = { body: 'cloud', color: 'pink', expression: 'surprised' };

/**
 * The job a member writes: a sentence is enough. Its role is read from the sentence, its
 * face is picked on the spot, and it starts with read only access.
 */
export const OwnJobCard = ({ pending, onHire }: HireProps) => {
  const { t } = useTranslation('settings', { keyPrefix: 'agents' });
  const [look, setLook] = useState(OWN_LOOK);
  const [job, setJob] = useState('');
  const instructions = job.trim();
  const role = roleName(instructions);

  return (
    <JobCard
      face={<PickableBloub look={look} onPick={setLook} size="lg" />}
      preset="read"
      name={role ?? t('starter.blank', 'Something else')}
      disabled={pending || !instructions}
      onHire={() =>
        onHire({
          name: role ?? t('starter.any', 'Team assistant'),
          look,
          instructions,
          preset: 'read',
        })
      }
    >
      <Textarea
        rows={3}
        aria-label={t('its-job', 'What it does')}
        placeholder={t(
          'instructions-placeholder-team',
          'Each morning, check unpaid invoices and remind the owner of each one.',
        )}
        value={job}
        onChange={(event) => setJob(event.target.value)}
      />
    </JobCard>
  );
};
